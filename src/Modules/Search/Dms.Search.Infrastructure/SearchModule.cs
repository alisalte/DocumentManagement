using System.Text.Json;
using Dms.Application;
using Dms.Authorization.Contracts;
using Dms.Documents.Contracts;
using Dms.Infrastructure;
using Dms.Infrastructure.Persistence;
using Dms.Search.Application;
using Dms.Search.Infrastructure.Engine;
using Dms.Search.Infrastructure.Extraction;
using Dms.Search.Infrastructure.Persistence;
using Dms.SharedKernel;
using Dms.Storage.Contracts;
using Dms.Web;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Dms.Search.Infrastructure;

public static class SearchModule
{
    /// <summary>Last of the document modules: it only reads the others.</summary>
    public const int MigrationOrder = 40;

    public static IServiceCollection AddSearchModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<SearchOptions>(configuration.GetSection(SearchOptions.SectionName));
        var options = configuration.GetSection(SearchOptions.SectionName).Get<SearchOptions>() ?? new SearchOptions();

        services.AddDmsModuleDbContext<SearchDbContext>(MigrationOrder, SearchDbContext.Schema);
        services.AddScoped<IContentExtractionRepository, ContentExtractionRepository>();

        // Both engines are optional: without OpenSearch search falls back to title/description/
        // file name in Postgres; without Tika, local Tesseract (or nothing) handles extraction.
        // Neither blocks filing a document.
        if (string.IsNullOrWhiteSpace(options.OpenSearchUrl))
        {
            services.AddSingleton<ISearchEngine, DisabledSearchEngine>();
        }
        else
        {
            services.AddHttpClient<ISearchEngine, OpenSearchEngine>(client => client.Timeout = TimeSpan.FromSeconds(30));
        }

        if (!string.IsNullOrWhiteSpace(options.TikaUrl))
        {
            // Preferred path: Tika Server with Tesseract fas+eng (deploy/tika). OCR of a long scan
            // takes minutes.
            services.AddHttpClient<ITextExtractor, TikaTextExtractor>(client => client.Timeout = TimeSpan.FromMinutes(20));
        }
        else if (options.Tesseract.Enabled && TesseractCliOcrEngine.CommandExists(options.Tesseract.Command))
        {
            // Local fallback: tesseract + poppler on the worker host (no Tika container required).
            services.AddSingleton<IOcrEngine, TesseractCliOcrEngine>();
            services.AddSingleton<ITextExtractor, LocalTextExtractor>();
        }
        else
        {
            services.AddSingleton<ITextExtractor, NullTextExtractor>();
        }

        services.AddScoped<DocumentIndexer>();
        services.AddScoped<IDocumentChangeListener, SearchDocumentChangeListener>();
        services.AddScoped<IObjectProcessedListener, SearchObjectProcessedListener>();

        services.AddScoped<IJobHandler, ExtractTextJob>();
        services.AddScoped<IJobHandler, IndexDocumentJob>();
        services.AddScoped<IJobHandler, ReindexJob>();
        services.AddScoped<IJobHandler, RetryFailedExtractionsJob>();
        services.AddRecurringJob(RetryFailedExtractionsJob.Type, TimeSpan.FromHours(1));

        services.AddScoped<IQueryHandler<SearchDocumentsQuery, Result<SearchResultDto>>, SearchDocumentsHandler>();
        services.AddScoped<IQueryHandler<SearchStatusQuery, Result<SearchStatusDto>>, SearchStatusHandler>();
        services.AddScoped<IQueryHandler<ListExtractionsQuery, Result<IReadOnlyList<ExtractionActivityDto>>>, ListExtractionsHandler>();
        services.AddScoped<ICommandHandler<StartReindexCommand, Result>, StartReindexHandler>();
        services.AddScoped<ICommandHandler<RetryFailedExtractionsCommand, Result<int>>, RetryFailedExtractionsHandler>();
        services.AddScoped<ICommandHandler<RequeueExtractionCommand, Result>, RequeueExtractionHandler>();
        services.AddScoped<IQueryHandler<MalwareScanStateQuery, Result<MalwareScanState>>, MalwareScanStateHandler>();
        services.AddScoped<ICommandHandler<SetMalwareScanningCommand, Result<MalwareScanState>>, SetMalwareScanningHandler>();
        services.AddScoped<ICommandHandler<ReprocessAllFilesCommand, Result>, ReprocessAllFilesHandler>();
        services.AddScoped<ICommandHandler<RereadDocumentTextCommand, Result<int>>, RereadDocumentTextHandler>();
        services.AddScoped<ExtractedTextAccess>();
        services.AddScoped<IQueryHandler<GetExtractedTextQuery, Result<ExtractedTextDto>>, GetExtractedTextHandler>();
        services.AddScoped<ICommandHandler<UpdateExtractedTextCommand, Result<ExtractedTextDto>>, UpdateExtractedTextHandler>();

        return services;
    }

    /// <summary>The POST form of search, for metadata conditions that do not fit a query string.</summary>
    public sealed record SearchRequest(
        string? Q,
        Guid? CategoryId,
        Guid? DocumentTypeId,
        string? MimeType,
        string? Tag,
        DateTimeOffset? From,
        DateTimeOffset? To,
        bool AllVersions,
        IReadOnlyList<MetadataFilterRequest>? Metadata,
        int? Page,
        int? PageSize,
        bool InFile = false,
        int? FiscalYear = null);

    public sealed record ExtractedTextRequest(string Text);

    public sealed record MalwareScanningRequest(bool Enabled);

    public sealed record MetadataFilterRequest(string Field, string Op, JsonElement Value);

    public static IEndpointRouteBuilder MapSearchEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var search = endpoints.MapGroup("/api/v1/search").WithTags("Search").RequireAuthorization();

        search.MapGet("", async (
                string? q,
                Guid? categoryId,
                Guid? documentTypeId,
                string? mimeType,
                string? tag,
                DateTimeOffset? from,
                DateTimeOffset? to,
                bool? allVersions,
                bool? inFile,
                int? fiscalYear,
                int? page,
                int? pageSize,
                IDispatcher dispatcher,
                CancellationToken ct) =>
            {
                var query = new SearchDocumentsQuery(q, categoryId, documentTypeId, mimeType, tag, from, to, allVersions ?? false, null, page, pageSize, inFile ?? false, fiscalYear);
                return (await dispatcher.QueryAsync(query, ct)).ToHttpResult();
            })
            .WithSummary("Full-text search over titles, metadata and file content, limited to what the caller may see.");

        search.MapPost("", async (SearchRequest request, IDispatcher dispatcher, CancellationToken ct) =>
            {
                var query = new SearchDocumentsQuery(
                    request.Q,
                    request.CategoryId,
                    request.DocumentTypeId,
                    request.MimeType,
                    request.Tag,
                    request.From,
                    request.To,
                    request.AllVersions,
                    request.Metadata?.Select(filter => new MetadataFilter(filter.Field, filter.Op, filter.Value)).ToList(),
                    request.Page,
                    request.PageSize,
                    request.InFile,
                    request.FiscalYear);
                return (await dispatcher.QueryAsync(query, ct)).ToHttpResult();
            })
            .WithSummary("Search with typed metadata conditions (eq, gt, gte, lt, lte, contains) within one document type.");

        search.MapPost("/documents/{documentId:guid}/reread", async (Guid documentId, IDispatcher dispatcher, CancellationToken ct) =>
                (await dispatcher.SendAsync(new RereadDocumentTextCommand(documentId), ct)).ToHttpResult(count => Results.Accepted(value: new { queued = count })))
            .WithSummary("Read the file text of a document again (OCR); needs EDIT on the document. Text corrected by hand is kept.");

        var admin = endpoints.MapGroup("/api/v1/admin/search")
            .WithTags("Administration: search")
            .RequireAuthorization()
            .RequireSystemPermission(PermissionCodes.AdminManageSearch);

        admin.MapGet("/status", async (IDispatcher dispatcher, CancellationToken ct) =>
                (await dispatcher.QueryAsync(new SearchStatusQuery(), ct)).ToHttpResult())
            .WithSummary("Engines, the live index, and how much text OCR and the text layer have produced.");

        admin.MapGet("/extractions", async (
                string? q,
                string? status,
                string? method,
                int? take,
                IDispatcher dispatcher,
                CancellationToken ct) =>
            (await dispatcher.QueryAsync(new ListExtractionsQuery(q, status, method, take), ct)).ToHttpResult())
            .WithSummary("Recent text extractions: which files OCR read, how many characters, and which failed.");

        admin.MapGet("/extractions/{storageObjectId:guid}/text", async (Guid storageObjectId, IDispatcher dispatcher, CancellationToken ct) =>
                (await dispatcher.QueryAsync(new GetExtractedTextQuery(storageObjectId), ct)).ToHttpResult())
            .WithSummary("The text OCR or the text layer read from one file; needs VIEW on a document that uses it (D5).");

        admin.MapPut("/extractions/{storageObjectId:guid}/text", async (
                Guid storageObjectId,
                ExtractedTextRequest request,
                IDispatcher dispatcher,
                CancellationToken ct) =>
            (await dispatcher.SendAsync(new UpdateExtractedTextCommand(storageObjectId, request.Text), ct)).ToHttpResult())
            .WithSummary("Correct the file text by hand, or add it where nothing was read; needs EDIT on the document. Reindexes it.");

        admin.MapPost("/extractions/{storageObjectId:guid}/rerun", async (Guid storageObjectId, IDispatcher dispatcher, CancellationToken ct) =>
            {
                var result = await dispatcher.SendAsync(new RequeueExtractionCommand(storageObjectId), ct);
                return result.IsSuccess ? Results.Accepted() : ApiResults.Problem(result.Error);
            })
            .WithSummary("Read one file again (OCR) with the current extractor; refused for text corrected by hand.");

        admin.MapPost("/reindex", async (IDispatcher dispatcher, CancellationToken ct) =>
            {
                var result = await dispatcher.SendAsync(new StartReindexCommand(), ct);
                return result.IsSuccess ? Results.Accepted() : ApiResults.Problem(result.Error);
            })
            .WithSummary("Rebuild the index into a new generation from Postgres and the stored text; no OCR is repeated.");

        admin.MapGet("/malware-scan", async (IDispatcher dispatcher, CancellationToken ct) =>
                (await dispatcher.QueryAsync(new MalwareScanStateQuery(), ct)).ToHttpResult())
            .WithSummary("Whether new files are scanned for malware, and how many files still wait for a scan.");

        admin.MapPut("/malware-scan", async (MalwareScanningRequest request, IDispatcher dispatcher, CancellationToken ct) =>
                (await dispatcher.SendAsync(new SetMalwareScanningCommand(request.Enabled), ct)).ToHttpResult())
            .WithSummary("Switch the malware scan on or off. Off also releases every file still waiting for a scan.");

        admin.MapPost("/reprocess-all", async (IDispatcher dispatcher, CancellationToken ct) =>
            {
                var result = await dispatcher.SendAsync(new ReprocessAllFilesCommand(), ct);
                return result.IsSuccess ? Results.Accepted() : ApiResults.Problem(result.Error);
            })
            .WithSummary("Queue pages and text extraction (OCR) again for every file; done work is skipped, hand-corrected text kept.");

        admin.MapPost("/retry-failed", async (IDispatcher dispatcher, CancellationToken ct) =>
                (await dispatcher.SendAsync(new RetryFailedExtractionsCommand(), ct)).ToHttpResult(count => Results.Ok(new { queued = count })))
            .WithSummary("Queue every failed text extraction again.");

        return endpoints;
    }
}

public sealed class SearchDbContextFactory : IDesignTimeDbContextFactory<SearchDbContext>
{
    public SearchDbContext CreateDbContext(string[] args) => new(
        DesignTimeSupport.CreateOptions<SearchDbContext>(SearchDbContext.Schema),
        DesignTimeSupport.CreateSession());
}
