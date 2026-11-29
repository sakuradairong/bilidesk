using BiliDesk.Core.Playback;

namespace BiliDesk.Core.Tests.Playback;

public sealed class PlaybackTeardownRetryTests
{
    private static readonly TimeSpan GuardTimeout = TimeSpan.FromSeconds(5);

    [Theory]
    [InlineData(false, false, false)]
    [InlineData(false, false, true)]
    [InlineData(false, true, false)]
    [InlineData(false, true, true)]
    [InlineData(true, false, false)]
    [InlineData(true, false, true)]
    [InlineData(true, true, false)]
    [InlineData(true, true, true)]
    public async Task FailedTeardown_ExplicitRetry_ReleasesOwner(
        bool disposePhase, bool canceledTask, bool disposeCoordinator)
    {
        var factory = new FakePlaybackBackendFactory();
        var coordinator = new PlaybackCoordinator(factory, new ManualPlaybackTimeProvider());
        var opened = await coordinator.OpenAsync(new PlaybackOpenRequest("first"));
        var backend = factory.Find(opened.SessionId)!;
        var failure = canceledTask
            ? Task.FromCanceled(new CancellationToken(true))
            : Task.FromException(new InvalidOperationException("asynchronous teardown failure"));
        if (disposePhase)
        {
            backend.DisposeHandler = () => new ValueTask(failure);
        }
        else
        {
            backend.StopHandler = _ => failure;
        }

        if (disposeCoordinator)
        {
            await coordinator.DisposeAsync();
            await Assert.ThrowsAsync<ObjectDisposedException>(
                () => coordinator.OpenAsync(new PlaybackOpenRequest("rejected")));
        }
        else
        {
            Assert.Equal(PlaybackStopStatus.Failed, (await coordinator.StopAsync()).Status);
            Assert.Equal(PlaybackOpenStatus.RejectedNotReleased,
                (await coordinator.OpenAsync(new PlaybackOpenRequest("rejected"))).Status);
        }

        Assert.Equal(PlaybackState.Faulted, coordinator.Snapshot.State);
        Assert.Equal(opened.SessionId, coordinator.CurrentSessionId);
        Assert.Single(factory.Created);
        backend.StopHandler = null;
        backend.DisposeHandler = null;

        if (disposeCoordinator)
        {
            await coordinator.DisposeAsync();
        }
        else
        {
            Assert.Equal(PlaybackStopStatus.Stopped, (await coordinator.StopAsync()).Status);
        }

        Assert.Equal(PlaybackState.Idle, coordinator.Snapshot.State);
        Assert.Null(coordinator.CurrentSessionId);
        Assert.Equal(disposePhase ? 1 : 2, backend.StopCalls);
        Assert.Equal(disposePhase ? 2 : 1, backend.DisposeCalls);
        if (!disposeCoordinator)
        {
            Assert.Equal(PlaybackOpenStatus.Opened,
                (await coordinator.OpenAsync(new PlaybackOpenRequest("replacement"))).Status);
        }

        await coordinator.DisposeAsync();
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task TimedOutTeardown_RetryWhilePending_DoesNotReenterBackend(bool disposePhase)
    {
        var factory = new FakePlaybackBackendFactory();
        var time = new ManualPlaybackTimeProvider();
        await using var coordinator = new PlaybackCoordinator(factory, time);
        var opened = await coordinator.OpenAsync(new PlaybackOpenRequest("first"));
        var backend = factory.Find(opened.SessionId)!;
        var completion = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        SetPhase(backend, disposePhase, completion.Task);

        var first = coordinator.StopAsync();
        await time.DelayStarted.WaitAsync(GuardTimeout);
        time.Elapse();
        Assert.Equal(PlaybackStopStatus.Failed, (await first.WaitAsync(GuardTimeout)).Status);

        var retry = coordinator.StopAsync();
        Assert.False(retry.IsCompleted);
        Assert.Equal(1, backend.StopCalls);
        Assert.Equal(disposePhase ? 1 : 0, backend.DisposeCalls);
        Assert.Equal(opened.SessionId, coordinator.CurrentSessionId);
        completion.SetResult();

        Assert.Equal(PlaybackStopStatus.Stopped, (await retry.WaitAsync(GuardTimeout)).Status);
        Assert.Equal(1, backend.StopCalls);
        Assert.Equal(1, backend.DisposeCalls);
        Assert.Null(coordinator.CurrentSessionId);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task TimedOutTeardown_LateFailure_CanBeRetried(bool disposePhase)
    {
        var factory = new FakePlaybackBackendFactory();
        var time = new ManualPlaybackTimeProvider();
        await using var coordinator = new PlaybackCoordinator(factory, time);
        var opened = await coordinator.OpenAsync(new PlaybackOpenRequest("first"));
        var backend = factory.Find(opened.SessionId)!;
        var completion = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        SetPhase(backend, disposePhase, completion.Task);

        var first = coordinator.StopAsync();
        await time.DelayStarted.WaitAsync(GuardTimeout);
        time.Elapse();
        Assert.Equal(PlaybackStopStatus.Failed, (await first.WaitAsync(GuardTimeout)).Status);
        completion.SetException(new InvalidOperationException("failure after timeout"));
        backend.StopHandler = null;
        backend.DisposeHandler = null;

        Assert.Equal(PlaybackStopStatus.Stopped, (await coordinator.StopAsync()).Status);
        Assert.Equal(disposePhase ? 1 : 2, backend.StopCalls);
        Assert.Equal(disposePhase ? 2 : 1, backend.DisposeCalls);
        Assert.Null(coordinator.CurrentSessionId);
    }

    private static void SetPhase(FakePlaybackBackend backend, bool disposePhase, Task task)
    {
        if (disposePhase)
        {
            backend.DisposeHandler = () => new ValueTask(task);
        }
        else
        {
            backend.StopHandler = _ => task;
        }
    }
}
