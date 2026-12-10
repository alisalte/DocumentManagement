using Dms.SharedKernel;

namespace Dms.Application;

/// <summary>
/// Lets a background task (the legacy fields backfill) act as the user who started it. The value
/// rides an AsyncLocal, so everything dispatched on that execution flow — commands, audit rows —
/// sees the real actor instead of an anonymous system principal. HTTP requests are unaffected:
/// the override is only set inside the background task's own execution context.
/// </summary>
public static class CurrentUserOverride
{
    private static readonly AsyncLocal<UserId?> Current = new();

    public static UserId? UserId => Current.Value;

    public static IDisposable ActAs(UserId userId)
    {
        var previous = Current.Value;
        Current.Value = userId;
        return new Restore(previous);
    }

    private sealed class Restore(UserId? previous) : IDisposable
    {
        void IDisposable.Dispose() => Current.Value = previous;
    }
}
