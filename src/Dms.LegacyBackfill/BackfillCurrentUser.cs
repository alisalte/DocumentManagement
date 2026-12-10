using System.Diagnostics;
using Dms.Application;
using Dms.SharedKernel;

namespace Dms.LegacyBackfill;

/// <summary>
/// Impersonates the administrator the backfill runs as, so domain commands keep their
/// actor/audit trail. The user id is loaded from identity.users before the host is built.
/// </summary>
public sealed class BackfillCurrentUser(UserId actor) : ICurrentUser
{
    public bool IsAuthenticated => true;

    public UserId? UserId => actor;

    public string? IpAddress => null;

    public string? UserAgent => "legacy-backfill";

    public string CorrelationId => Activity.Current?.TraceId.ToString() ?? "legacy-backfill";
}
