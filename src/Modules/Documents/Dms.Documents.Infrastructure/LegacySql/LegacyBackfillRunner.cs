using System.Text.Json;
using Dms.Application;
using Dms.Audit.Contracts;
using Dms.DocumentTypes.Application;
using Dms.DocumentTypes.Contracts;
using Dms.Documents.Application;
using Dms.Documents.Contracts;
using Dms.Documents.Domain;
using Dms.Documents.Infrastructure.Persistence;
using Dms.SharedKernel;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace Dms.Documents.Infrastructure.LegacySql;

/// <summary>
/// Fields & category backfill from the legacy ArchiveSaman SQL Server onto already-imported
/// documents, started from the admin page (the «ورود مستقیم از سامانه» panel). Same job as the
/// Dms.LegacyBackfill console tool, running in-process: the catalog is read from the SQL Server,
/// documents are matched through documents.import_source_index, their schemas extended with the
/// legacy sanad fields, and the documents moved from the flat «واردات» root into the گروه‌بندی →
/// پرونده tree. Every write goes through the domain commands, so validation, versioning and the
/// audit trail stay intact; documents already marked with legacy_sanad_id are skipped, so a
/// re-run after an interruption simply continues. Progress lives in memory (one API instance);
/// a restart shows the run as interrupted and clicking the button again resumes safely.
/// </summary>
public sealed class LegacyBackfillRunner(
    IServiceScopeFactory scopeFactory,
    ILegacySqlArchive archive,
    TimeProvider timeProvider,
    ILogger<LegacyBackfillRunner> logger) : ILegacyBackfillQueue, IHostedService
{
    private readonly Lock _gate = new();
    private readonly CancellationTokenSource _shutdown = new();
    private LegacyBackfillState? _state;
    private (Task Task, CancellationTokenSource Stop)? _running;

    public LegacyBackfillStatusDto? Snapshot()
    {
        lock (_gate)
        {
            return _state?.ToDto();
        }
    }

    public Result Start(LegacySqlConnectionSettings settings, UserId actor, bool dryRun)
    {
        lock (_gate)
        {
            if (_running is not null && !_running.Value.Task.IsCompleted)
            {
                return Result.Failure(Error.Conflict(
                    "legacy_backfill.already_running",
                    "A backfill run is already in progress; wait for it to finish or cancel it first."));
            }

            var state = new LegacyBackfillState
            {
                Phase = "Starting",
                DryRun = dryRun,
                Target = $"{settings.Database} @ {settings.Server}",
                StartedAt = timeProvider.GetUtcNow(),
            };
            var stop = CancellationTokenSource.CreateLinkedTokenSource(_shutdown.Token);
            _state = state;
            _running = (Task.Run(() => RunAsync(state, settings, actor, stop.Token)), stop);
            return Result.Success();
        }
    }

    public void Cancel()
    {
        lock (_gate)
        {
            if (_running is { } running)
            {
                _state?.MarkCancelRequested();
                running.Stop.Cancel();
            }
        }
    }

    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        await _shutdown.CancelAsync();
        Task? task;
        lock (_gate)
        {
            task = _running?.Task;
        }

        if (task is not null)
        {
            await task.WaitAsync(cancellationToken).ContinueWith(_ => { }, TaskScheduler.Default);
        }
    }

    private async Task RunAsync(LegacyBackfillState state, LegacySqlConnectionSettings settings, UserId actor, CancellationToken stop)
    {
        using var actorScope = CurrentUserOverride.ActAs(actor);
        var now = () => timeProvider.GetUtcNow();
        try
        {
            state.Phase = "ReadingCatalog";
            logger.LogInformation("Legacy backfill: reading the old catalog from {Target} (dry-run: {DryRun}).", settings, state.DryRun);

            LegacyArchiveCatalog catalog;
            await using (var session = await archive.OpenAsync(settings, stop))
            {
                catalog = await session.ReadCatalogAsync(stop);
            }

            state.CatalogSanads = catalog.Sanads.Count;
            state.CatalogCases = catalog.Cases.Count;
            logger.LogInformation(
                "Legacy backfill: {Sanads} sanads, {Cases} cases, {Warnings} warnings.",
                catalog.Sanads.Count, catalog.Cases.Count, catalog.Warnings.Count);

            // --- Match imported documents to legacy sanads through the import source index. ---
            state.Phase = "Matching";
            var sanadDocs = new Dictionary<string, List<Guid>>(StringComparer.Ordinal);
            var docIds = new List<Guid>();
            var (indexRows, docs, rootId, allCategories) = await InScopeAsync(async services =>
            {
                var db = services.GetRequiredService<DocumentsDbContext>();
                var connection = (NpgsqlConnection)db.Database.GetDbConnection();
                await connection.OpenAsync(stop);

                long rows = 0;
                await using (var command = new NpgsqlCommand(
                    "SELECT source_id, document_id FROM documents.import_source_index", connection))
                await using (var reader = await command.ExecuteReaderAsync(stop))
                {
                    while (await reader.ReadAsync(stop))
                    {
                        stop.ThrowIfCancellationRequested();
                        rows++;
                        var sourceId = reader.GetString(0);
                        var documentId = reader.GetGuid(1);
                        var sanadId = SanadIdOf(sourceId, catalog);
                        if (sanadId is null || !catalog.Sanads.ContainsKey(sanadId))
                        {
                            continue;
                        }

                        if (!sanadDocs.TryGetValue(sanadId, out var list))
                        {
                            sanadDocs[sanadId] = list = [];
                        }

                        list.Add(documentId);
                        docIds.Add(documentId);
                    }
                }

                // The current metadata of every matched document, in chunks so the driver never
                // sees a six-figure parameter array.
                var found = new Dictionary<Guid, DocRow>();
                foreach (var chunk in docIds.Distinct().Chunk(10_000))
                {
                    await using var command = new NpgsqlCommand(
                        """
                        SELECT d.id, d.title, d.description, d.category_id, d.document_type_id, d.current_version_id,
                               COALESCE(v.dynamic_data, '{}')
                          FROM documents.documents d
                          LEFT JOIN documents.document_versions v ON v.id = d.current_version_id
                         WHERE d.id = ANY(@ids) AND d.deleted_at IS NULL
                        """, connection);
                    command.Parameters.AddWithValue("ids", chunk);
                    await using var reader = await command.ExecuteReaderAsync(stop);
                    while (await reader.ReadAsync(stop))
                    {
                        var row = new DocRow(
                            reader.GetGuid(0),
                            reader.GetString(1),
                            reader.IsDBNull(2) ? null : reader.GetString(2),
                            reader.GetGuid(3),
                            reader.GetGuid(4),
                            reader.IsDBNull(5) ? null : reader.GetGuid(5),
                            reader.GetString(6));
                        found[row.Id] = row;
                    }
                }

                var categories = services.GetRequiredService<ICategoryRepository>();
                var all = (await categories.ListAsync(stop)).ToList();
                var root = all.FirstOrDefault(category => category.ParentId is null)
                    ?? throw new InvalidOperationException("No category root found.");
                return (rows, found, root.Id, all);
            });

            state.IndexRows = (int)Math.Min(indexRows, int.MaxValue);
            state.MatchedDocuments = docIds.Count;
            state.MatchedSanads = sanadDocs.Count;
            state.MissingDocuments = docIds.Count - docs.Count;
            logger.LogInformation(
                "Legacy backfill: {Rows} index rows, {Docs} matched documents, {DocsFound} found in the archive.",
                indexRows, docIds.Count, docs.Count);

            var remaining = sanadDocs
                .Where(pair => pair.Value.Any(id => docs.TryGetValue(id, out var doc)
                    && !doc.DynamicData.Contains("\"legacy_sanad_id\"", StringComparison.Ordinal)))
                .ToList();
            state.SanadsTotal = remaining.Count;
            if (remaining.Count == 0)
            {
                state.Phase = "Completed";
                state.FinishedAt = now();
                logger.LogInformation("Legacy backfill: nothing to do.");
                return;
            }

            // --- Extend the schema of every affected document type with the sanad fields. --------
            state.Phase = "ExtendingSchemas";
            var publishedTypes = new HashSet<Guid>();
            var typeIds = remaining.SelectMany(pair => pair.Value)
                .Where(docs.ContainsKey)
                .Select(id => docs[id].DocumentTypeId)
                .Distinct()
                .ToList();
            foreach (var typeId in typeIds)
            {
                stop.ThrowIfCancellationRequested();
                await InScopeAsync(async services =>
                {
                    var dispatcher = services.GetRequiredService<IDispatcher>();
                    var schema = await dispatcher.QueryAsync<Result<DocumentTypeSchema>>(
                        new GetSchemaQuery(null, typeId), stop);
                    if (schema.IsFailure || schema.Value is null)
                    {
                        logger.LogWarning(
                            "Legacy backfill: document type {TypeId} has no published schema; metadata is written without validation.",
                            typeId);
                        return;
                    }

                    publishedTypes.Add(typeId);
                    var current = schema.Value;
                    var existing = new HashSet<string>(current.Fields.Select(field => field.Code), StringComparer.OrdinalIgnoreCase);
                    var added = LegacyArchiveMapper.SanadFieldDefinitions
                        .Where(definition => !existing.Contains(definition.Code))
                        .ToList();
                    if (added.Count == 0)
                    {
                        return;
                    }

                    if (state.DryRun)
                    {
                        state.FieldsWouldAdd += added.Count;
                        return;
                    }

                    var fields = current.Fields.ToList();
                    var order = fields.Select(field => field.DisplayOrder).DefaultIfEmpty(0).Max();
                    foreach (var (code, labelFa, type) in added)
                    {
                        fields.Add(new FieldSchema
                        {
                            Code = code,
                            Label = new LocalizedText(labelFa),
                            Type = type,
                            IsSearchable = true,
                            DisplayOrder = ++order,
                        });
                    }

                    var saved = await dispatcher.SendAsync<Result>(
                        new SaveDraftSchemaCommand(typeId, fields, current.Rules), stop);
                    if (saved.IsFailure)
                    {
                        throw new InvalidOperationException($"Saving the draft schema of {typeId} failed: {saved.Error?.Message}");
                    }

                    var published = await dispatcher.SendAsync<Result<Guid>>(
                        new PublishDocumentTypeVersionCommand(typeId), stop);
                    if (published.IsFailure)
                    {
                        throw new InvalidOperationException($"Publishing the schema of {typeId} failed: {published.Error?.Message}");
                    }

                    state.FieldsAdded += added.Count;
                    state.TypesExtended++;
                });
            }

            // --- Build/reuse the گروه‌بندی → پرونده folders and apply each sanad. ---------------
            state.Phase = "Applying";
            var folderCache = new Dictionary<string, Guid>(StringComparer.Ordinal);
            var processed = 0;
            foreach (var (sanadId, ids) in remaining)
            {
                stop.ThrowIfCancellationRequested();
                var sanad = catalog.Sanads[sanadId];
                var fieldsJson = LegacyArchiveMapper.SanadFields(catalog, sanad)
                    ?? new Dictionary<string, JsonElement>(StringComparer.Ordinal);
                var folderPath = LegacyArchiveMapper.SanadFolder(catalog, sanad);
                if (processed < 5)
                {
                    state.SampleFolders.Add($"{sanadId} ← {folderPath}");
                }

                await using var scope = scopeFactory.CreateAsyncScope();
                var services = scope.ServiceProvider;
                var dispatcher = services.GetRequiredService<IDispatcher>();

                Guid? targetCategory = null;
                if (!state.DryRun)
                {
                    targetCategory = await EnsureCategoryAsync(
                        folderPath, folderCache, allCategories, rootId, actor, sanadId, state, stop);
                    if (targetCategory is null)
                    {
                        state.Failed += ids.Count;
                        state.AddFailure($"سند {sanadId}: ساخت پوشه ناموفق ({folderPath})");
                        continue;
                    }
                }

                foreach (var id in ids)
                {
                    if (!docs.TryGetValue(id, out var doc) || doc.CurrentVersionId is null)
                    {
                        continue;
                    }

                    if (doc.DynamicData.Contains("\"legacy_sanad_id\"", StringComparison.Ordinal))
                    {
                        state.Skipped++;
                        continue;
                    }

                    try
                    {
                        if (!state.DryRun)
                        {
                            var merged = MergeMetadata(doc.DynamicData, fieldsJson);
                            var metadata = await dispatcher.SendAsync<Result<MetadataUpdateDto>>(
                                new UpdateMetadataCommand(
                                    id,
                                    merged,
                                    "بازخوانی فیلدها از سامانه قدیمی (ArchiveSaman)",
                                    null,
                                    UpgradeSchema: publishedTypes.Contains(doc.DocumentTypeId),
                                    IdempotencyKey: $"legacy-backfill:{sanadId}:{id}"),
                                stop);
                            if (metadata.IsFailure)
                            {
                                throw new InvalidOperationException(metadata.Error?.Message);
                            }

                            state.MetadataDone++;
                            if (doc.CategoryId != targetCategory)
                            {
                                var moved = await dispatcher.SendAsync<Result>(
                                    new UpdateDocumentCommand(id, doc.Title, doc.Description, targetCategory!.Value), stop);
                                if (moved.IsFailure)
                                {
                                    throw new InvalidOperationException(moved.Error?.Message);
                                }

                                state.CategoryMoves++;
                            }
                        }
                    }
                    catch (Exception error) when (error is not OperationCanceledException)
                    {
                        state.Failed++;
                        state.AddFailure($"سند {sanadId} / سند جدید {id}: {error.Message}");
                    }
                }

                processed++;
                state.SanadsProcessed = processed;
                if (processed % 500 == 0)
                {
                    logger.LogInformation(
                        "Legacy backfill: {Done}/{Total} sanads · metadata {Metadata} · moves {Moves} · failed {Failed}",
                        processed, remaining.Count, state.MetadataDone, state.CategoryMoves, state.Failed);
                }
            }

            // --- Report leftover folders of the old flat layout. --------------------------------
            state.Phase = "Reporting";
            foreach (var category in allCategories.Where(category => category.ParentId == rootId))
            {
                stop.ThrowIfCancellationRequested();
                if (!category.Name.StartsWith("پرونده ", StringComparison.Ordinal)
                    && category.Name != LegacyArchiveMapper.NoCaseFolder
                    && category.Name != LegacyArchiveMapper.SamplesFolder)
                {
                    continue;
                }

                var empty = await InScopeAsync(async services =>
                {
                    var categories = services.GetRequiredService<ICategoryRepository>();
                    return !await categories.HasDocumentsAsync(category.Id, stop)
                        && !await categories.HasChildrenAsync(category.Id, stop);
                });
                if (empty)
                {
                    state.EmptyOldFolders++;
                    if (state.EmptyOldFolderNames.Count < 20)
                    {
                        state.EmptyOldFolderNames.Add(category.Name);
                    }
                }
            }

            state.Phase = "Completed";
            state.FinishedAt = now();
            logger.LogInformation(
                "Legacy backfill finished: metadata {Metadata} · moves {Moves} · skipped {Skipped} · failed {Failed}.",
                state.MetadataDone, state.CategoryMoves, state.Skipped, state.Failed);
            await WriteAuditAsync(state, actor, AuditActions.LegacySqlBackfillCompleted, AuditOutcome.Success, null);
        }
        catch (OperationCanceledException) when (!_shutdown.IsCancellationRequested)
        {
            state.Phase = "Cancelled";
            state.FinishedAt = now();
            logger.LogWarning("Legacy backfill cancelled by the admin.");
            await WriteAuditAsync(state, actor, AuditActions.LegacySqlBackfillCancelled, AuditOutcome.Success, null);
        }
        catch (Exception exception)
        {
            state.Phase = _shutdown.IsCancellationRequested ? "Cancelled" : "Failed";
            state.Error = exception.Message;
            state.FinishedAt = now();
            logger.LogError(exception, "Legacy backfill failed.");
            await WriteAuditAsync(state, actor, AuditActions.LegacySqlBackfillFailed, AuditOutcome.Failed, exception.Message);
        }
    }

    private async Task<Guid?> EnsureCategoryAsync(
        string folderPath,
        Dictionary<string, Guid> folderCache,
        List<Category> allCategories,
        CategoryId rootId,
        UserId actor,
        string sanadId,
        LegacyBackfillState state,
        CancellationToken stop)
    {
        if (folderCache.TryGetValue(folderPath, out var cached))
        {
            return cached;
        }

        var segments = folderPath.Split('/', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var parentId = rootId;
        for (var index = 0; index < segments.Length; index++)
        {
            var segment = segments[index];
            var isLeafUnderRoot = index == segments.Length - 1 && segments.Length >= 2
                && segments[0] == LegacyArchiveMapper.RootFolder;
            Category? next = null;

            // A «پرونده *» folder the first import left directly under the root moves under its
            // گروه‌بندی instead of being duplicated, when it is an empty leaf with the same name.
            if (isLeafUnderRoot && segment.StartsWith("پرونده ", StringComparison.Ordinal))
            {
                next = await InScopeAsync<Category?>(async services =>
                {
                    var categories = services.GetRequiredService<ICategoryRepository>();
                    var dispatcher = services.GetRequiredService<IDispatcher>();
                    var oldLeaf = await categories.FindSiblingByNameAsync(rootId, segment, stop);
                    if (oldLeaf is null
                        || oldLeaf.Name != segment
                        || await categories.HasChildrenAsync(oldLeaf.Id, stop))
                    {
                        return null;
                    }

                    var moved = await dispatcher.SendAsync<Result>(
                        new MoveCategoryCommand(oldLeaf.Id.Value, parentId.Value), stop);
                    if (moved.IsFailure)
                    {
                        return null;
                    }

                    state.FoldersMoved++;
                    return await categories.FindAsync(oldLeaf.Id, stop) ?? oldLeaf;
                });
            }

            next ??= allCategories.FirstOrDefault(category =>
                category.ParentId == parentId
                && (category.Name.Equals(segment, StringComparison.OrdinalIgnoreCase)
                    || category.Code.Equals(segment, StringComparison.OrdinalIgnoreCase)));
            if (next is null)
            {
                var created = await InScopeAsync<Category?>(async services =>
                {
                    var categories = services.GetRequiredService<ICategoryRepository>();
                    var db = services.GetRequiredService<DocumentsDbContext>();
                    var parent = allCategories.First(category => category.Id == parentId);
                    var code = new string(segment.Where(char.IsLetterOrDigit).Take(12).ToArray()).ToUpperInvariant();
                    if (string.IsNullOrEmpty(code))
                    {
                        code = Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
                    }

                    var category = Category.Create(parent, segment, code, null, actor, timeProvider.GetUtcNow());
                    if (category.IsFailure)
                    {
                        state.AddFailure($"سند {sanadId}: ساخت پوشه «{segment}» ناموفق: {category.Error?.Message}");
                        return null;
                    }

                    categories.Add(category.Value);
                    await db.SaveChangesAsync(stop);
                    allCategories.Add(category.Value);
                    state.FoldersCreated++;
                    return category.Value;
                });
                if (created is null)
                {
                    return null;
                }

                next = created;
            }

            parentId = next.Id;
        }

        folderCache[folderPath] = parentId.Value;
        return parentId.Value;
    }

    private async Task WriteAuditAsync(LegacyBackfillState state, UserId actor, string action, AuditOutcome outcome, string? error)
    {
        try
        {
            await InScopeAsync(async services =>
            {
                var audit = services.GetRequiredService<IAuditWriter>();
                await audit.WriteAsync(
                    new AuditRecord
                    {
                        Action = action,
                        UserId = actor,
                        EntityType = "LegacyBackfill",
                        Outcome = outcome,
                        Metadata = new Dictionary<string, object?>
                        {
                            ["dryRun"] = state.DryRun,
                            ["target"] = state.Target,
                            ["sanadsTotal"] = state.SanadsTotal,
                            ["sanadsProcessed"] = state.SanadsProcessed,
                            ["metadataDone"] = state.MetadataDone,
                            ["categoryMoves"] = state.CategoryMoves,
                            ["skipped"] = state.Skipped,
                            ["failed"] = state.Failed,
                            ["error"] = error,
                        },
                    },
                    CancellationToken.None);
            });
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Could not audit the legacy backfill run.");
        }
    }

    /// <summary>Runs work with a fresh DI scope; command handlers commit their own state.</summary>
    private async Task InScopeAsync(Func<IServiceProvider, Task> work)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        await work(scope.ServiceProvider);
    }

    private async Task<T> InScopeAsync<T>(Func<IServiceProvider, Task<T>> work)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        return await work(scope.ServiceProvider);
    }

    private static string? SanadIdOf(string sourceId, LegacyArchiveCatalog catalog)
    {
        const string digits = "0123456789";
        if (sourceId.StartsWith("sanad-", StringComparison.Ordinal))
        {
            var span = sourceId.AsSpan("sanad-".Length);
            var end = span.IndexOfAnyExcept(digits);
            return end > 0 ? span[..end].ToString() : null;
        }

        if (sourceId.StartsWith("peyvast-", StringComparison.Ordinal))
        {
            var span = sourceId.AsSpan("peyvast-".Length);
            var end = span.IndexOfAnyExcept(digits);
            if (end <= 0)
            {
                return null;
            }

            var peyvastId = span[..end].ToString();
            return LegacyArchiveMapper.Id(catalog.Peyvasts.GetValueOrDefault(peyvastId)?["idsanad"]);
        }

        return null;
    }

    private static JsonElement MergeMetadata(string existing, IReadOnlyDictionary<string, JsonElement> incoming)
    {
        var merged = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        using (var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(existing) ? "{}" : existing))
        {
            foreach (var property in document.RootElement.EnumerateObject())
            {
                merged[property.Name] = property.Value.Clone();
            }
        }

        foreach (var (code, value) in incoming)
        {
            merged[code] = value;
        }

        return JsonSerializer.SerializeToElement(merged);
    }

    private sealed record DocRow(
        Guid Id,
        string Title,
        string? Description,
        Guid CategoryId,
        Guid DocumentTypeId,
        Guid? CurrentVersionId,
        string DynamicData);
}

/// <summary>The admin page's start/cancel/status surface over the single in-process run.</summary>
public interface ILegacyBackfillQueue
{
    LegacyBackfillStatusDto? Snapshot();

    Result Start(LegacySqlConnectionSettings settings, UserId actor, bool dryRun);

    void Cancel();
}
