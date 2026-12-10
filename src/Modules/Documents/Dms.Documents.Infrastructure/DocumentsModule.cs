using Dms.Application;
using Dms.Audit.Contracts;
using Dms.Authorization.Contracts;
using Dms.Documents.Application;
using Dms.Documents.Contracts;
using Dms.Documents.Domain;
using Dms.Documents.Infrastructure.LegacySql;
using Dms.Documents.Infrastructure.Persistence;
using Dms.Infrastructure;
using Dms.Infrastructure.Persistence;
using Dms.SharedKernel;
using Dms.Storage.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Dms.Documents.Infrastructure;

public static class DocumentsModule
{
    /// <summary>After storage (25) and document types (28): the migration adds foreign keys to both.</summary>
    public const int MigrationOrder = 30;

    public static IServiceCollection AddDocumentsModule(this IServiceCollection services)
    {
        services.AddDmsModuleDbContext<DocumentsDbContext>(MigrationOrder, DocumentsDbContext.Schema);

        services.AddScoped<ICategoryRepository, CategoryRepository>();
        services.AddScoped<IDocumentRepository, DocumentRepository>();
        services.AddScoped<IIndicatorCounter, IndicatorCounterStore>();
        services.AddScoped<IndicatorNumberAllocator>();
        services.AddScoped<ICommandHandler<RegisterIndicatorCommand, Result<string>>, RegisterIndicatorHandler>();
        services.AddScoped<ITagRepository, TagRepository>();
        services.AddScoped<IDocumentReadModel, DocumentReadModel>();
        services.AddScoped<IRecordRepository, RecordRepository>();
        services.AddScoped<IRecordReadModel, RecordReadModel>();
        services.AddScoped<IRecordImmutabilityGuard, RecordImmutabilityGuard>();
        services.AddScoped<IRetentionPolicyRepository, RetentionPolicyRepository>();
        services.AddScoped<ILegalHoldRepository, LegalHoldRepository>();
        services.AddScoped<ILegalHoldGuard, LegalHoldGuard>();
        services.AddScoped<IDispositionRepository, DispositionRepository>();
        services.AddScoped<IDestructionCertificateRepository, DestructionCertificateRepository>();
        services.AddScoped<IDispositionReadModel, DispositionReadModel>();
        services.AddScoped<IImportJobRepository, ImportJobRepository>();
        services.AddScoped<IImportItemRepository, ImportItemRepository>();
        services.AddScoped<IImportMappingRepository, ImportMappingRepository>();
        services.AddScoped<IImportSourceIndexRepository, ImportSourceIndexRepository>();
        services.AddScoped<IClassificationLevelRepository, ClassificationLevelRepository>();
        services.AddScoped<IClassificationCatalog, ClassificationCatalogService>();
        services.AddScoped<ImportValidator>();
        services.AddScoped<ImportItemImporter>();
        services.AddScoped<ImportJobFactory>();
        services.AddScoped<ILegacyExtractionRepository, LegacyExtractionRepository>();
        services.AddScoped<LegacySqlGate>();
        services.AddOptions<LegacySqlOptions>().BindConfiguration(LegacySqlOptions.SectionName);
        services.AddSingleton<ILegacySqlArchive, SqlServerLegacyArchive>();
        services.AddSingleton<LegacyExtractionRunner>();
        services.AddSingleton<ILegacyExtractionQueue>(provider => provider.GetRequiredService<LegacyExtractionRunner>());
        services.AddHostedService(provider => provider.GetRequiredService<LegacyExtractionRunner>());

        services.AddSingleton<LegacyBackfillRunner>();
        services.AddSingleton<ILegacyBackfillQueue>(provider => provider.GetRequiredService<LegacyBackfillRunner>());
        services.AddHostedService(provider => provider.GetRequiredService<LegacyBackfillRunner>());
        services.AddOptions<ImportOptions>().BindConfiguration(ImportOptions.SectionName);
        services.AddScoped<IDocumentLocator, DocumentLocator>();
        services.AddScoped<IDocumentVersionReader, DocumentVersionReader>();
        services.AddScoped<IAuditNameSource, DocumentAuditNames>();
        services.AddScoped<IDocumentApprovalGateway, DocumentApprovalGateway>();

        // Replaced by the Workflow module when it is registered.
        services.TryAddScoped<IVersionCreatedHook, NoVersionCreatedHook>();

        // The real category tree and document state replace the phase 1 flat stand-in,
        // regardless of the order in which the modules are registered.
        services.RemoveAll<IResourceHierarchy>();
        services.AddScoped<IResourceHierarchy, DocumentResourceHierarchy>();

        services.AddScoped<DocumentAccess>();
        services.AddScoped<FileDuplicates>();
        services.AddScoped<UploadAttachment>();
        services.AddScoped<TagResolver>();
        services.AddScoped<MetadataGate>();
        services.AddScoped<DocumentChanges>();
        services.AddScoped<IDocumentIndexSource, DocumentIndexSource>();
        services.AddScoped<IDocumentTitleSearch, DocumentTitleSearch>();

        services.AddScoped<ICommandHandler<CreateCategoryCommand, Result<Guid>>, CreateCategoryHandler>();
        services.AddScoped<ICommandHandler<UpdateCategoryCommand, Result>, UpdateCategoryHandler>();
        services.AddScoped<ICommandHandler<MoveCategoryCommand, Result>, MoveCategoryHandler>();

        services.AddScoped<ICommandHandler<RegisterUploadCommand, Result<UploadResultDto>>, RegisterUploadHandler>();
        services.AddScoped<ICommandHandler<CreateDocumentCommand, Result<CreatedVersionDto>>, CreateDocumentHandler>();
        services.AddScoped<ICommandHandler<AddVersionCommand, Result<CreatedVersionDto>>, AddVersionHandler>();
        services.AddScoped<ICommandHandler<UpdateDocumentCommand, Result>, UpdateDocumentHandler>();
        services.AddScoped<ICommandHandler<UpdateMetadataCommand, Result<MetadataUpdateDto>>, UpdateMetadataHandler>();
        services.AddScoped<ICommandHandler<SetDocumentTagsCommand, Result>, SetDocumentTagsHandler>();
        services.AddScoped<ICommandHandler<SetDocumentWatermarkCommand, Result>, SetDocumentWatermarkHandler>();
        services.AddScoped<ICommandHandler<DeleteDocumentCommand, Result>, DeleteDocumentHandler>();
        services.AddScoped<ICommandHandler<RestoreDocumentCommand, Result>, RestoreDocumentHandler>();
        services.AddScoped<ICommandHandler<PurgeDocumentCommand, Result>, PurgeDocumentHandler>();
        services.AddScoped<ICommandHandler<OpenContentCommand, Result<StoredContent>>, OpenContentHandler>();

        services.AddScoped<ICommandHandler<CreateRecordClassCommand, Result<Guid>>, CreateRecordClassHandler>();
        services.AddScoped<ICommandHandler<UpdateRecordClassCommand, Result>, UpdateRecordClassHandler>();
        services.AddScoped<ICommandHandler<CreateRecordSeriesCommand, Result<Guid>>, CreateRecordSeriesHandler>();
        services.AddScoped<ICommandHandler<UpdateRecordSeriesCommand, Result>, UpdateRecordSeriesHandler>();
        services.AddScoped<ICommandHandler<DeclareRecordCommand, Result<Guid>>, DeclareRecordHandler>();
        services.AddScoped<ICommandHandler<TransitionRecordCommand, Result>, TransitionRecordHandler>();
        services.AddScoped<IQueryHandler<GetRecordByDocumentQuery, Result<RecordSummaryDto>>, GetRecordByDocumentHandler>();
        services.AddScoped<IQueryHandler<GetRecordQuery, Result<RecordSummaryDto>>, GetRecordHandler>();
        services.AddScoped<IQueryHandler<ListRecordClassesQuery, Result<IReadOnlyList<RecordClassDto>>>, ListRecordClassesHandler>();
        services.AddScoped<IQueryHandler<ListRecordSeriesQuery, Result<IReadOnlyList<RecordSeriesDto>>>, ListRecordSeriesHandler>();

        services.AddScoped<ICommandHandler<CreateRetentionPolicyCommand, Result<Guid>>, CreateRetentionPolicyHandler>();
        services.AddScoped<ICommandHandler<UpdateRetentionPolicyCommand, Result>, UpdateRetentionPolicyHandler>();
        services.AddScoped<ICommandHandler<AssignRetentionPolicyCommand, Result>, AssignRetentionPolicyHandler>();
        services.AddScoped<ICommandHandler<SetRetentionExceptionCommand, Result>, SetRetentionExceptionHandler>();
        services.AddScoped<ICommandHandler<ClearRetentionExceptionCommand, Result>, ClearRetentionExceptionHandler>();
        services.AddScoped<ICommandHandler<PlaceLegalHoldCommand, Result<Guid>>, PlaceLegalHoldHandler>();
        services.AddScoped<ICommandHandler<ReleaseLegalHoldCommand, Result>, ReleaseLegalHoldHandler>();
        services.AddScoped<IQueryHandler<ListRetentionPoliciesQuery, Result<IReadOnlyList<RetentionPolicyDto>>>, ListRetentionPoliciesHandler>();
        services.AddScoped<IQueryHandler<ListLegalHoldsQuery, Result<IReadOnlyList<LegalHoldDto>>>, ListLegalHoldsHandler>();

        services.AddScoped<ICommandHandler<RequestDispositionCommand, Result<Guid>>, RequestDispositionHandler>();
        services.AddScoped<ICommandHandler<ApproveDispositionCommand, Result>, ApproveDispositionHandler>();
        services.AddScoped<ICommandHandler<RejectDispositionCommand, Result>, RejectDispositionHandler>();
        services.AddScoped<ICommandHandler<DestroyDispositionCommand, Result<Guid>>, DestroyDispositionHandler>();
        services.AddScoped<IQueryHandler<GetDispositionQuery, Result<DispositionDto>>, GetDispositionHandler>();
        services.AddScoped<IQueryHandler<GetDispositionByRecordQuery, Result<DispositionDto>>, GetDispositionByRecordHandler>();
        services.AddScoped<IQueryHandler<ListPendingDisposalQuery, Result<IReadOnlyList<PendingDisposalItemDto>>>, ListPendingDisposalHandler>();
        services.AddScoped<IQueryHandler<GetDestructionCertificateQuery, Result<DestructionCertificateDto>>, GetDestructionCertificateHandler>();
        services.AddScoped<IQueryHandler<GetDestructionCertificateByRecordQuery, Result<DestructionCertificateDto>>, GetDestructionCertificateByRecordHandler>();

        services.AddScoped<ICommandHandler<CreateImportJobCommand, Result<Guid>>, CreateImportJobHandler>();
        services.AddScoped<ICommandHandler<ValidateImportJobCommand, Result<ImportValidationReportDto>>, ValidateImportJobHandler>();
        services.AddScoped<ICommandHandler<StartImportJobCommand, Result>, StartImportJobHandler>();
        services.AddScoped<ICommandHandler<PauseImportJobCommand, Result>, PauseImportJobHandler>();
        services.AddScoped<ICommandHandler<ResumeImportJobCommand, Result>, ResumeImportJobHandler>();
        services.AddScoped<ICommandHandler<RetryFailedImportCommand, Result>, RetryFailedImportHandler>();
        services.AddScoped<IQueryHandler<ListImportJobsQuery, Result<IReadOnlyList<ImportJobDto>>>, ListImportJobsHandler>();
        services.AddScoped<IQueryHandler<GetImportJobQuery, Result<ImportJobDto>>, GetImportJobHandler>();
        services.AddScoped<IQueryHandler<ListImportItemsQuery, Result<IReadOnlyList<ImportItemDto>>>, ListImportItemsHandler>();
        services.AddScoped<ICommandHandler<GetImportReportCommand, Result<ImportReportDto>>, GetImportReportHandler>();
        services.AddScoped<ICommandHandler<TestLegacySqlConnectionCommand, Result<LegacyArchiveProbeDto>>, TestLegacySqlConnectionHandler>();
        services.AddScoped<ICommandHandler<StartLegacyExtractionCommand, Result<Guid>>, StartLegacyExtractionHandler>();
        services.AddScoped<ICommandHandler<ResumeLegacyExtractionCommand, Result>, ResumeLegacyExtractionHandler>();
        services.AddScoped<ICommandHandler<CancelLegacyExtractionCommand, Result>, CancelLegacyExtractionHandler>();
        services.AddScoped<IQueryHandler<ListLegacyExtractionsQuery, Result<IReadOnlyList<LegacyExtractionDto>>>, ListLegacyExtractionsHandler>();
        services.AddScoped<IQueryHandler<GetLegacyExtractionQuery, Result<LegacyExtractionDto>>, GetLegacyExtractionHandler>();
        services.AddScoped<ICommandHandler<CreateClassificationLevelCommand, Result<Guid>>, CreateClassificationLevelHandler>();
        services.AddScoped<IQueryHandler<ListClassificationLevelsQuery, Result<IReadOnlyList<ClassificationLevelInfo>>>, ListClassificationLevelsHandler>();

        services.AddScoped<IJobHandler, RetentionAdvanceJob>();
        services.AddScoped<IJobHandler, ImportRunJob>();
        services.AddScoped<IJobHandler, ImportValidateJob>();
        services.AddScoped<IJobHandler, IndicatorNumberingJob>();
        services.AddScoped<IQueryHandler<GetIndicatorBackfillQuery, Result<IndicatorBackfillDto>>, GetIndicatorBackfillHandler>();
        services.AddScoped<ICommandHandler<StartIndicatorBackfillCommand, Result<IndicatorBackfillDto>>, StartIndicatorBackfillHandler>();
        services.AddRecurringJob(RetentionAdvanceJob.Type, TimeSpan.FromHours(1));

        services.AddOptions<PreviewOptions>().BindConfiguration(PreviewOptions.SectionName);
        services.AddScoped<PreviewService>();
        services.AddScoped<ICommandHandler<OpenPreviewCommand, Result<PreviewDto>>, OpenPreviewHandler>();
        services.AddScoped<ICommandHandler<StartPrintCommand, Result<PreviewDto>>, StartPrintHandler>();
        services.AddScoped<ICommandHandler<RetryProcessingCommand, Result>, RetryProcessingHandler>();
        services.AddScoped<IQueryHandler<GetPreviewPageQuery, Result<StoredContent>>, GetPreviewPageHandler>();
        services.AddScoped<IQueryHandler<GetThumbnailQuery, Result<StoredContent>>, GetThumbnailHandler>();

        services.AddScoped<IQueryHandler<ListDocumentsQuery, Result<PagedResult<DocumentListItemDto>>>,
            ListDocumentsHandler>();
        services.AddScoped<IQueryHandler<ListCategoryDocumentCountsQuery, Result<IReadOnlyList<CategoryDocumentCountDto>>>,
            ListCategoryDocumentCountsHandler>();
        services.AddScoped<IQueryHandler<ListFiscalYearsQuery, Result<FiscalYearOverviewDto>>, ListFiscalYearsHandler>();
        services.AddScoped<IQueryHandler<GetDocumentQuery, Result<DocumentDetailsDto>>, GetDocumentHandler>();
        services.AddScoped<IQueryHandler<ListVersionsQuery, Result<IReadOnlyList<DocumentVersionDto>>>,
            ListVersionsHandler>();
        services.AddScoped<IQueryHandler<GetVersionQuery, Result<VersionDetailsDto>>, GetVersionHandler>();
        services.AddScoped<IQueryHandler<ListRecycleBinQuery, Result<PagedResult<DocumentListItemDto>>>,
            ListRecycleBinHandler>();
        services.AddScoped<IQueryHandler<ListTagsQuery, Result<IReadOnlyList<TagDto>>>, ListTagsHandler>();
        services.AddScoped<IQueryHandler<ListCategoriesQuery, Result<IReadOnlyList<CategoryNodeDto>>>,
            ListCategoriesHandler>();

        services.AddScoped<IDataSeeder, RootCategorySeeder>();
        services.AddScoped<IDataSeeder, FiscalYearBackfillSeeder>();

        return services;
    }
}

/// <summary>
/// Every document needs a category (section 5.2), and an ACL entry on the root then covers the
/// whole archive. The root is created once; administrators build the tree below it.
/// </summary>
public sealed class RootCategorySeeder(DocumentsDbContext context, TimeProvider timeProvider) : IDataSeeder
{
    public const string RootCode = "ROOT";

    public int Order => 30;

    public string Name => "root category";

    public async Task SeedAsync(CancellationToken cancellationToken)
    {
        if (await context.Categories.AnyAsync(category => category.ParentId == null, cancellationToken))
        {
            return;
        }

        var root = Category.Create(null, "اسناد", RootCode, "ریشه‌ی بایگانی", createdBy: null, timeProvider.GetUtcNow());
        context.Categories.Add(root.Value);
    }
}

/// <summary>
/// Documents filed before fiscal years existed get the Jalali year of their creation time.
/// A year of 0 is closed, so this runs with the migrator before anyone edits those rows.
/// </summary>
public sealed class FiscalYearBackfillSeeder(DocumentsDbContext context) : IDataSeeder
{
    public int Order => 31;

    public string Name => "fiscal year backfill";

    public async Task SeedAsync(CancellationToken cancellationToken)
    {
        var pending = await context.Documents
            .IgnoreQueryFilters()
            .Where(document => document.FiscalYear == 0)
            .ToListAsync(cancellationToken);

        foreach (var document in pending)
        {
            document.AssignFiscalYear(PersianFiscalYear.Of(document.CreatedAt));
        }
    }
}

public sealed class DocumentsDbContextFactory : IDesignTimeDbContextFactory<DocumentsDbContext>
{
    public DocumentsDbContext CreateDbContext(string[] args) => new(
        DesignTimeSupport.CreateOptions<DocumentsDbContext>(DocumentsDbContext.Schema),
        DesignTimeSupport.CreateSession());
}
