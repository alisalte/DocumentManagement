using Dms.Documents.Contracts;

namespace Dms.Documents.Infrastructure.LegacySql;

/// <summary>Mutable progress of the one backfill run, snapped into a DTO for the admin UI.</summary>
public sealed class LegacyBackfillState
{
    private readonly Lock _gate = new();

    public string Phase { get; set; } = "Starting";

    public bool DryRun { get; init; }

    public string Target { get; init; } = string.Empty;

    public DateTimeOffset StartedAt { get; init; }

    public DateTimeOffset? FinishedAt { get; set; }

    public int CatalogSanads { get; set; }

    public int CatalogCases { get; set; }

    public int IndexRows { get; set; }

    public int MatchedDocuments { get; set; }

    public int MatchedSanads { get; set; }

    public int MissingDocuments { get; set; }

    public int SanadsTotal { get; set; }

    public int SanadsProcessed { get; set; }

    public int MetadataDone { get; set; }

    public int CategoryMoves { get; set; }

    public int Skipped { get; set; }

    public int Failed { get; set; }

    public int TypesExtended { get; set; }

    public int FieldsAdded { get; set; }

    public int FieldsWouldAdd { get; set; }

    public int FoldersCreated { get; set; }

    public int FoldersMoved { get; set; }

    public int EmptyOldFolders { get; set; }

    public bool CancelRequested { get; private set; }

    public string? Error { get; set; }

    public List<string> Failures { get; } = [];

    public List<string> SampleFolders { get; } = [];

    public List<string> EmptyOldFolderNames { get; } = [];

    public void AddFailure(string failure)
    {
        lock (_gate)
        {
            if (Failures.Count < 20)
            {
                Failures.Add(failure);
            }
        }
    }

    public void MarkCancelRequested() => CancelRequested = true;

    public LegacyBackfillStatusDto ToDto() =>
        new(
            Phase,
            DryRun,
            Target,
            StartedAt,
            FinishedAt,
            CatalogSanads,
            CatalogCases,
            IndexRows,
            MatchedDocuments,
            MatchedSanads,
            MissingDocuments,
            SanadsTotal,
            SanadsProcessed,
            MetadataDone,
            CategoryMoves,
            Skipped,
            Failed,
            TypesExtended,
            FieldsAdded,
            FieldsWouldAdd,
            FoldersCreated,
            FoldersMoved,
            EmptyOldFolders,
            CancelRequested,
            Error,
            Failures.ToArray(),
            SampleFolders.Take(5).ToArray(),
            EmptyOldFolderNames.ToArray());
}
