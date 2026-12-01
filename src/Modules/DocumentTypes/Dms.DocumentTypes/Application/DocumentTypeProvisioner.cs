using Dms.Audit.Contracts;
using Dms.DocumentTypes.Contracts;
using Dms.DocumentTypes.Domain;
using Dms.SharedKernel;

namespace Dms.DocumentTypes.Application;

/// <summary>
/// Implements <see cref="IDocumentTypeProvisioner"/> with the same building blocks as the admin
/// handlers (repository, domain aggregate, design validation), so a type created by an import is
/// indistinguishable from one created by hand — and editable afterwards.
/// </summary>
public sealed class DocumentTypeProvisioner(
    IDocumentTypeRepository repository,
    IAuditWriter audit,
    TimeProvider timeProvider) : IDocumentTypeProvisioner
{
    public async Task<Result> EnsurePublishedSchemaAsync(
        string code,
        string name,
        string? description,
        IReadOnlyList<FieldSchema> fields,
        UserId? actor,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(name))
        {
            return Result.Failure(Error.Validation("document_type.invalid", "A code and a name are required."));
        }

        var normalized = code.Trim().ToUpperInvariant();

        var existing = await repository.FindByCodeAsync(normalized, cancellationToken);
        if (existing is not null)
        {
            return existing.LatestPublishedVersionId is null
                ? Result.Failure(Error.Conflict(
                    "document_type.unpublished",
                    $"Document type '{normalized}' exists but has no published schema version; publish one before importing."))
                : Result.Success();
        }

        var design = SchemaDesignValidator.Validate(fields, [], new Dictionary<string, FieldType>(StringComparer.Ordinal));
        if (design.IsFailure)
        {
            return design;
        }

        var now = timeProvider.GetUtcNow();
        var documentType = DocumentType.Create(normalized, name, description, now);
        var replaced = documentType.ReplaceDraftSchema(fields, [], now);
        if (replaced.IsFailure)
        {
            return replaced;
        }

        var published = documentType.PublishDraft(actor, now);
        if (published.IsFailure)
        {
            return Result.Failure(published.Error);
        }

        repository.Add(documentType);
        await audit.WriteAsync(
            new AuditRecord
            {
                Action = AuditActions.DocumentTypeCreated,
                ActorType = AuditActorType.System,
                UserId = actor,
                EntityType = "DocumentType",
                EntityId = documentType.Id.Value,
                Metadata = new Dictionary<string, object?>
                {
                    ["code"] = documentType.Code,
                    ["origin"] = "import-provisioning",
                    ["fields"] = fields.Select(field => field.Code).ToList(),
                },
            },
            cancellationToken);
        return Result.Success();
    }
}
