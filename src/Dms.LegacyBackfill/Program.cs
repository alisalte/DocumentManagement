using System.Diagnostics;
using System.Text.Json;
using Dms.Application;
using Dms.Audit.Infrastructure;
using Dms.Authorization.Infrastructure;
using Dms.DocumentTypes.Application;
using Dms.DocumentTypes.Contracts;
using Dms.DocumentTypes.Infrastructure;
using Dms.Documents.Application;
using Dms.Documents.Domain;
using Dms.Documents.Infrastructure;
using Dms.Documents.Infrastructure.Persistence;
using Dms.Identity.Infrastructure;
using Dms.Infrastructure;
using Dms.LegacyBackfill;
using Dms.Notifications.Infrastructure;
using Dms.Search.Infrastructure;
using Dms.Sharing.Infrastructure;
using Dms.SharedKernel;
using Dms.Storage.Infrastructure;
using Dms.Workflow.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Npgsql;

// Fields & category backfill from the legacy ArchiveSaman SQL Server onto already-imported
// documents. Files are never read again: documents are matched through import_source_index
// (sanad-{IDSanad}-file-{ID}), enriched with structured metadata, and moved from the flat
// «واردات» root into the گروه‌بندی → پرونده tree. All writes go through the domain commands,
// so validation, versioning and the audit trail stay intact.
//
//   ConnectionStrings__Dms  DMS Postgres (same env vars as the API)
//   LEGACY_SQL_DSN        old SQL Server, e.g. Server=ip;Database=ArchiveSaman;User Id=dms_reader;Password=...;Encrypt=no;TrustServerCertificate=yes
//   args: --dry-run         report only, write nothing
//         --user <name>     act as this user (default: the oldest active system administrator)

var dryRun = args.Contains("--dry-run", StringComparer.Ordinal);
var userIndex = Array.IndexOf(args, "--user");
var username = userIndex >= 0 && userIndex + 1 < args.Length ? args[userIndex + 1] : null;

var legacyDsn = Environment.GetEnvironmentVariable("LEGACY_SQL_DSN");
if (string.IsNullOrWhiteSpace(legacyDsn))
{
    Console.Error.WriteLine("LEGACY_SQL_DSN is not set.");
    return 1;
}

var builder = Host.CreateApplicationBuilder(args);
var connectionString = builder.Configuration.GetConnectionString("Dms")
    ?? throw new InvalidOperationException("No database connection string. Set ConnectionStrings__Dms in the environment.");

// The actor must be a real user: publish/metadata commands reject a null UserId, and the
// permission evaluator short-circuits for system administrators.
Guid actorId;
await using (var probe = new NpgsqlConnection(connectionString))
{
    await probe.OpenAsync();
    var sql = username is null
        ? "SELECT id FROM identity.users WHERE is_active AND is_system_admin ORDER BY created_at LIMIT 1"
        : "SELECT id FROM identity.users WHERE is_active AND lower(username) = lower(@u)";
    await using var command = new NpgsqlCommand(sql, probe);
    if (username is not null)
    {
        command.Parameters.AddWithValue("u", username);
    }

    if (await command.ExecuteScalarAsync() is not Guid id)
    {
        Console.Error.WriteLine(username is null
            ? "No active system administrator found; pass --user <username>."
            : $"Active user '{username}' not found.");
        return 1;
    }

    actorId = id;
}

builder.Services.AddDmsBuildingBlocks(connectionString);
builder.Services.AddIdentityModule(builder.Configuration);
builder.Services.AddAuthorizationModule();
builder.Services.AddAuditModule();
builder.Services.AddStorageModule(builder.Configuration);
builder.Services.AddDocumentTypesModule();
builder.Services.AddDocumentsModule();
builder.Services.AddWorkflowModule();
builder.Services.AddSharingModule(builder.Configuration);
builder.Services.AddNotificationsModule();
builder.Services.AddSearchModule(builder.Configuration);
builder.Services.AddScoped<ICurrentUser>(_ => new BackfillCurrentUser(new UserId(actorId)));

using var host = builder.Build();
await using var scope = host.Services.CreateAsyncScope();
var services = scope.ServiceProvider;
var dispatcher = services.GetRequiredService<IDispatcher>();
var categories = services.GetRequiredService<ICategoryRepository>();
var archive = services.GetRequiredService<ILegacySqlArchive>();
var db = services.GetRequiredService<DocumentsDbContext>();
var time = services.GetRequiredService<TimeProvider>();
var actor = new UserId(actorId);
var now = time.GetUtcNow();
var ct = CancellationToken.None;

Console.WriteLine(dryRun ? "حالت آزمایشی (dry-run): هیچ تغییری اعمال نمی‌شود." : "حالت واقعی: تغییرات اعمال می‌شود.");

// --- 1. Read the legacy catalog (fields + grouping trees; no file bytes). -------------------
var legacyBuilder = new SqlConnectionStringBuilder(legacyDsn);
var settings = new LegacySqlConnectionSettings(
    legacyBuilder.DataSource,
    legacyBuilder.InitialCatalog,
    legacyBuilder.IntegratedSecurity ? null : legacyBuilder.UserID,
    legacyBuilder.IntegratedSecurity ? null : legacyBuilder.Password,
    legacyBuilder.Encrypt == SqlConnectionEncryptOption.Mandatory,
    legacyBuilder.TrustServerCertificate);
Console.WriteLine($"در حال خواندن کاتالوگ قدیمی از {settings} …");

LegacyArchiveCatalog catalog;
await using (var session = await archive.OpenAsync(settings, ct))
{
    catalog = await session.ReadCatalogAsync(ct);
}

Console.WriteLine($"اسناد قدیمی: {catalog.Sanads.Count} · پرونده‌ها: {catalog.Cases.Count} · " +
    $"گروه‌بندی پرونده: {catalog.GrouhBandi.Count} · گروه‌بندی سند: {catalog.GrouhBandiSanad.Count}");
foreach (var warning in catalog.Warnings)
{
    Console.WriteLine($"هشدار: {warning}");
}

// --- 2. Match imported documents to legacy sanads through the import source index. ------------
var connection = (NpgsqlConnection)db.Database.GetDbConnection();
await connection.OpenAsync(ct);

var sanadDocs = new Dictionary<string, List<Guid>>(StringComparer.Ordinal);
var docIds = new List<Guid>();
long indexRows = 0;
await using (var command = new NpgsqlCommand("SELECT source_id, document_id FROM documents.import_source_index", connection))
await using (var reader = await command.ExecuteReaderAsync(ct))
{
    while (await reader.ReadAsync(ct))
    {
        indexRows++;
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

Console.WriteLine($"ردیف‌های فهرست منبع: {indexRows:N0} · اسناد قابل تطبیق: {docIds.Count:N0} روی {sanadDocs.Count:N0} سند قدیمی");

// --- 3. Load the affected documents with their current metadata. -----------------------------
var docs = new Dictionary<Guid, DocRow>();
await using (var command = new NpgsqlCommand(
    """
    SELECT d.id, d.title, d.description, d.category_id, d.document_type_id, d.current_version_id,
           COALESCE(v.dynamic_data, '{}')
      FROM documents.documents d
      LEFT JOIN documents.document_versions v ON v.id = d.current_version_id
     WHERE d.id = ANY(@ids) AND d.deleted_at IS NULL
    """, connection))
{
    command.Parameters.AddWithValue("ids", docIds.ToArray());
    await using var reader = await command.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
        var row = new DocRow(
            reader.GetGuid(0),
            reader.GetString(1),
            reader.IsDBNull(2) ? null : reader.GetString(2),
            reader.GetGuid(3),
            reader.GetGuid(4),
            reader.IsDBNull(5) ? null : reader.GetGuid(5),
            reader.GetString(6));
        docs[row.Id] = row;
    }
}

var missing = docIds.Count - docs.Count;
if (missing > 0)
{
    Console.WriteLine($"توجه: {missing:N0} سندِ فهرست‌شده حذف شده یا پیدا نشد.");
}

var remaining = sanadDocs
    .Where(pair => pair.Value.Any(id => docs.TryGetValue(id, out var doc)
        && !doc.DynamicData.Contains("\"legacy_sanad_id\"", StringComparison.Ordinal)))
    .ToList();
Console.WriteLine($"سندهای نیازمند بک‌فیل: {remaining.Count:N0} (بقیه قبلاً منتقل شده‌اند)");

if (remaining.Count == 0)
{
    Console.WriteLine("کاری برای انجام نیست.");
    return 0;
}

// --- 4. Extend the schema of every affected document type with the sanad fields. --------------
var typeIds = remaining.SelectMany(pair => pair.Value)
    .Where(docs.ContainsKey)
    .Select(id => docs[id].DocumentTypeId)
    .Distinct()
    .ToList();
var publishedTypes = new HashSet<Guid>();
Console.WriteLine($"انواع سند درگیر: {typeIds.Count}");
foreach (var typeId in typeIds)
{
    var schema = await dispatcher.QueryAsync<Result<DocumentTypeSchema>>(
        new GetSchemaQuery(null, typeId), ct);
    if (schema.IsFailure || schema.Value is null)
    {
        Console.WriteLine($"  نوع {typeId}: بدون اسکیمای منتشرشده؛ متادیتا بدون اعتبارسنجی نوشته می‌شود.");
        continue;
    }

    publishedTypes.Add(typeId);

    var current = schema.Value;
    var existing = new HashSet<string>(current.Fields.Select(field => field.Code), StringComparer.OrdinalIgnoreCase);
    var added = LegacyArchiveMapper.SanadFieldDefinitions
        .Where(definition => !existing.Contains(definition.Code))
        .ToList();
    if (added.Count == 0)
    {
        Console.WriteLine($"  نوع {typeId}: فیلدها از قبل هستند.");
        continue;
    }

    if (dryRun)
    {
        Console.WriteLine($"  نوع {typeId}: {added.Count} فیلد جدید ({string.Join(", ", added.Select(a => a.Code))})");
        continue;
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
        new SaveDraftSchemaCommand(typeId, fields, current.Rules), ct);
    if (saved.IsFailure)
    {
        Console.WriteLine($"  نوع {typeId}: ذخیره پیش‌نویس ناموفق: {saved.Error?.Message}");
        continue;
    }

    var published = await dispatcher.SendAsync<Result<Guid>>(
        new PublishDocumentTypeVersionCommand(typeId), ct);
    Console.WriteLine(published.IsSuccess
        ? $"  نوع {typeId}: {added.Count} فیلد اضافه و منتشر شد."
        : $"  نوع {typeId}: انتشار ناموفق: {published.Error?.Message}");
}

// --- 5. Build/reuse the گروه‌بندی → پرونده folders and apply each sanad. ---------------------
var allCategories = (await categories.ListAsync(ct)).ToList();
var root = allCategories.FirstOrDefault(category => category.ParentId is null);
if (root is null)
{
    Console.Error.WriteLine("No category root found.");
    return 1;
}

var folderCache = new Dictionary<string, Guid>(StringComparer.Ordinal);
var movedCategories = 0;
var metadataDone = 0;
var categoryDone = 0;
var skipped = 0;
var failed = 0;
var failures = new List<string>();
var processed = 0;

foreach (var (sanadId, ids) in remaining)
{
    processed++;
    var sanad = catalog.Sanads[sanadId];
    var fieldsJson = LegacyArchiveMapper.SanadFields(catalog, sanad)
        ?? new Dictionary<string, JsonElement>(StringComparer.Ordinal);
    var folderPath = LegacyArchiveMapper.SanadFolder(catalog, sanad);

    if (dryRun && processed <= 5)
    {
        Console.WriteLine($"  نمونه: سند {sanadId} → {folderPath} · {ids.Count} فایل");
    }

    Guid? targetCategory = null;
    if (!dryRun)
    {
        targetCategory = await EnsureCategoryAsync(folderPath);
        if (targetCategory is null)
        {
            failed += ids.Count;
            failures.Add($"سند {sanadId}: ساخت پوشه ناموفق ({folderPath})");
            continue;
        }
    }

    foreach (var id in ids)
    {
        if (!docs.TryGetValue(id, out var doc))
        {
            continue;
        }

        if (doc.DynamicData.Contains("\"legacy_sanad_id\"", StringComparison.Ordinal))
        {
            skipped++;
            continue;
        }

        try
        {
            if (!dryRun)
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
                    ct);
                if (metadata.IsFailure)
                {
                    throw new InvalidOperationException(metadata.Error?.Message);
                }

                metadataDone++;
                if (doc.CategoryId != targetCategory)
                {
                    var moved = await dispatcher.SendAsync<Result>(
                        new UpdateDocumentCommand(id, doc.Title, doc.Description, targetCategory!.Value), ct);
                    if (moved.IsFailure)
                    {
                        throw new InvalidOperationException(moved.Error?.Message);
                    }

                    categoryDone++;
                }
            }
        }
        catch (Exception error)
        {
            failed++;
            if (failures.Count < 20)
            {
                failures.Add($"سند {sanadId} / سند جدید {id}: {error.Message}");
            }
        }
    }

    if (processed % 500 == 0)
    {
        Console.WriteLine($"پیشرفت: {processed:N0}/{remaining.Count:N0} سند · متادیتا: {metadataDone:N0} · انتقال: {categoryDone:N0} · خطا: {failed:N0}");
    }
}

// --- 6. Report leftover folders of the old flat layout. --------------------------------------
var oldLayout = allCategories
    .Where(category => category.ParentId == root.Id
        && (category.Name.StartsWith("پرونده ", StringComparison.Ordinal)
            || category.Name == LegacyArchiveMapper.NoCaseFolder
            || category.Name == LegacyArchiveMapper.SamplesFolder))
    .ToList();
var emptyOld = new List<string>();
foreach (var category in oldLayout)
{
    if (!await categories.HasDocumentsAsync(category.Id, ct)
        && !await categories.HasChildrenAsync(category.Id, ct))
    {
        emptyOld.Add(category.Name);
    }
}

Console.WriteLine();
Console.WriteLine($"پایان. متادیتا: {metadataDone:N0} · انتقال دسته: {categoryDone:N0} · ردشده (قبلاً منتقل): {skipped:N0} · خطا: {failed:N0}");
Console.WriteLine($"دسته‌های خالیِ مانده از چیدمان قدیم (قابل حذف از رابط مدیریت): {emptyOld.Count}");
foreach (var name in emptyOld.Take(20))
{
    Console.WriteLine($"  - {name}");
}

foreach (var failure in failures)
{
    Console.Error.WriteLine($"خطا: {failure}");
}

return failed > 0 ? 2 : 0;

// Maps an import source id to its legacy sanad id: «sanad-{IDSanad}-file-{ID}» directly, and
// «peyvast-{IDPeyvast}-file-{ID}» through tbl_PeyvasteSanad.IDSanad. Anything else is skipped.
static string? SanadIdOf(string sourceId, LegacyArchiveCatalog catalog)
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

// Finds or creates the category chain for a root-relative path. Folders created by the import
// directly under the root (the old flat layout) are moved under their گروه‌بندی instead of
// being duplicated, when they are empty leaves with the same name.
async Task<Guid?> EnsureCategoryAsync(string folderPath)
{
    if (folderCache.TryGetValue(folderPath, out var cached))
    {
        return cached;
    }

    var segments = folderPath.Split('/', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    var parent = root!;
    for (var index = 0; index < segments.Length; index++)
    {
        var segment = segments[index];
        var isLeafUnderRoot = index == segments.Length - 1 && segments.Length >= 2
            && segments[0] == LegacyArchiveMapper.RootFolder;
        Category? next = null;

        if (isLeafUnderRoot && segment.StartsWith("پرونده ", StringComparison.Ordinal))
        {
            var oldLeaf = await categories.FindSiblingByNameAsync(root!.Id, segment, ct);
            if (oldLeaf is not null
                && oldLeaf.Name == segment
                && !await categories.HasChildrenAsync(oldLeaf.Id, ct))
            {
                var moved = await dispatcher.SendAsync<Result>(
                    new MoveCategoryCommand(oldLeaf.Id.Value, parent.Id.Value), ct);
                if (moved.IsSuccess)
                {
                    movedCategories++;
                    oldLeaf = await categories.FindAsync(oldLeaf.Id, ct) ?? oldLeaf;
                    folderCache[folderPath] = oldLeaf.Id.Value;
                    return oldLeaf.Id.Value;
                }
            }
        }

        next ??= allCategories.FirstOrDefault(category =>
            category.ParentId == parent.Id
            && (category.Name.Equals(segment, StringComparison.OrdinalIgnoreCase)
                || category.Code.Equals(segment, StringComparison.OrdinalIgnoreCase)));
        if (next is null)
        {
            var code = new string(segment.Where(char.IsLetterOrDigit).Take(12).ToArray()).ToUpperInvariant();
            if (string.IsNullOrEmpty(code))
            {
                code = Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
            }

            var created = Category.Create(parent, segment, code, null, actor, now);
            if (created.IsFailure)
            {
                return null;
            }

            categories.Add(created.Value);
            await db.SaveChangesAsync(ct);
            allCategories.Add(created.Value);
            next = created.Value;
        }

        parent = next;
    }

    folderCache[folderPath] = parent.Id.Value;
    return parent.Id.Value;
}

static JsonElement MergeMetadata(string existing, IReadOnlyDictionary<string, JsonElement> incoming)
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

internal sealed record DocRow(
    Guid Id,
    string Title,
    string? Description,
    Guid CategoryId,
    Guid DocumentTypeId,
    Guid? CurrentVersionId,
    string DynamicData);
