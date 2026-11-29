using System.Reflection;
using BiliDesk.Core.Playback;

namespace BiliDesk.Core.Tests.Playback;

public sealed class PlaybackOpenRaceTests
{
    private static readonly TimeSpan GuardTimeout = TimeSpan.FromSeconds(5);

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task CanceledOpen_PreservesActiveSessionEvents(bool cancelWhileQueued)
    {
        var factory = new FakePlaybackBackendFactory();
        await using var coordinator = new PlaybackCoordinator(factory, new ManualPlaybackTimeProvider());
        var opened = await coordinator.OpenAsync(new PlaybackOpenRequest("active"));
        var sink = factory.SinkFor(opened.SessionId);
        using var cancellation = new CancellationTokenSource();
        var gate = GateFor(coordinator);
        await gate.WaitAsync();
        try
        {
            if (!cancelWhileQueued)
            {
                cancellation.Cancel();
            }

            var canceledOpen = coordinator.OpenAsync(new PlaybackOpenRequest("canceled"), cancellation.Token);
            if (cancelWhileQueued)
            {
                // 请求尚未提交时，当前 Playing 会话仍然拥有事件资格。
                sink.Publish(new PlaybackEvent(opened.SessionId, PlaybackEventKind.Progress, 5, 100));
                Assert.Equal(5, coordinator.Snapshot.PositionSeconds);
                cancellation.Cancel();
            }

            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => canceledOpen);
        }
        finally
        {
            cancellation.Cancel();
            gate.Release();
        }

        sink.Publish(new PlaybackEvent(opened.SessionId, PlaybackEventKind.Progress, 25, 100));
        Assert.Equal(25, coordinator.Snapshot.PositionSeconds);
        sink.Publish(new PlaybackEvent(opened.SessionId, PlaybackEventKind.Failed, Message: "active failure"));
        Assert.Equal("active failure", coordinator.Snapshot.Message);
        sink.Publish(new PlaybackEvent(opened.SessionId, PlaybackEventKind.EndOfFile, 100, 100));
        Assert.True(coordinator.Snapshot.Ended);
        Assert.Equal(100, coordinator.Snapshot.PositionSeconds);
        Assert.Equal(opened.SessionId, coordinator.CurrentSessionId);
        Assert.Single(factory.Created);
        Assert.Equal(0, factory.Find(opened.SessionId)!.StopCalls);
    }

    [Fact]
    public async Task StopSampledWhileIdle_DoesNotStopSessionOpenedAheadOfIt()
    {
        var factory = new FakePlaybackBackendFactory();
        await using var coordinator = new PlaybackCoordinator(factory, new ManualPlaybackTimeProvider());
        var gate = GateFor(coordinator);
        await gate.WaitAsync();
        Task<PlaybackOpenResult> opening;
        Task<PlaybackStopResult> staleStop;
        try
        {
            // 仅注入调度：Open 先排队，但尚未取得 gate，也没有创建 _current。
            opening = coordinator.OpenAsync(new PlaybackOpenRequest("new"));
            staleStop = coordinator.StopAsync();
        }
        finally
        {
            gate.Release();
        }

        var opened = await opening.WaitAsync(GuardTimeout);
        var stopped = await staleStop.WaitAsync(GuardTimeout);
        Assert.Equal(PlaybackOpenStatus.Opened, opened.Status);
        Assert.Equal(PlaybackStopStatus.AlreadyIdle, stopped.Status);
        Assert.Equal(PlaybackState.Playing, coordinator.Snapshot.State);
        Assert.Equal(opened.SessionId, coordinator.CurrentSessionId);
        Assert.Equal(0, factory.Find(opened.SessionId)!.StopCalls);
    }

    [Theory]
    [InlineData("success")]
    [InlineData("stop-failure")]
    [InlineData("dispose-failure")]
    [InlineData("stop-timeout")]
    [InlineData("dispose-timeout")]
    public async Task CancellationBeforeFactoryReturns_OwnsAndCleansBackend(string cleanup)
    {
        var factory = new FakePlaybackBackendFactory();
        var time = new ManualPlaybackTimeProvider();
        var returnBackend = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        factory.Handler = async (_, backend, _) =>
        {
            // 故意忽略取消，模拟完成/取消竞态下正常返回的工厂。
            await returnBackend.Task;
            return backend;
        };
        await using var coordinator = new PlaybackCoordinator(factory, time);
        var notifications = new List<PlaybackSnapshot>();
        coordinator.SnapshotChanged += notifications.Add;
        using var cancellation = new CancellationTokenSource();
        var opening = coordinator.OpenAsync(new PlaybackOpenRequest("canceled"), cancellation.Token);
        var session = await factory.FirstCreateStarted.WaitAsync(GuardTimeout);
        var backend = factory.Find(session)!;
        var finishCleanup = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var cleanupStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var stopToken = new CancellationToken(true);
        backend.StopHandler = token =>
        {
            stopToken = token;
            cleanupStarted.TrySetResult();
            return cleanup switch
            {
                "stop-failure" => Task.FromException(new InvalidOperationException("stop failed")),
                "dispose-failure" or "dispose-timeout" => Task.CompletedTask,
                _ => finishCleanup.Task,
            };
        };
        backend.DisposeHandler = () => cleanup switch
        {
            "dispose-failure" => ValueTask.FromException(new InvalidOperationException("dispose failed")),
            "dispose-timeout" => new ValueTask(finishCleanup.Task),
            _ => ValueTask.CompletedTask,
        };
        cancellation.Cancel();
        returnBackend.SetResult();
        try
        {
            Assert.Same(cleanupStarted.Task,
                await Task.WhenAny(cleanupStarted.Task, opening).WaitAsync(GuardTimeout));
            Assert.False(stopToken.CanBeCanceled);
            if (cleanup == "success")
            {
                Assert.False(opening.IsCompleted);
                Assert.Equal(session, coordinator.CurrentSessionId);
                finishCleanup.SetResult();
                var exception = await Assert.ThrowsAnyAsync<OperationCanceledException>(
                    () => opening.WaitAsync(GuardTimeout));
                Assert.Equal(cancellation.Token, exception.CancellationToken);
                Assert.Equal(PlaybackState.Idle, coordinator.Snapshot.State);
                Assert.Null(coordinator.CurrentSessionId);
                Assert.Equal(1, backend.StopCalls);
                Assert.Equal(1, backend.DisposeCalls);
            }
            else
            {
                if (cleanup.EndsWith("timeout", StringComparison.Ordinal))
                {
                    await time.DelayStarted.WaitAsync(GuardTimeout);
                    if (cleanup == "dispose-timeout")
                    {
                        await backend.DisposeStarted.WaitAsync(GuardTimeout);
                    }

                    time.Elapse();
                }

                var result = await opening.WaitAsync(GuardTimeout);
                Assert.Equal(PlaybackOpenStatus.RejectedNotReleased, result.Status);
                Assert.Equal(PlaybackState.Faulted, coordinator.Snapshot.State);
                Assert.Equal(session, coordinator.CurrentSessionId);
                Assert.Equal(PlaybackOpenStatus.RejectedNotReleased,
                    (await coordinator.OpenAsync(new PlaybackOpenRequest("rejected"))).Status);
                Assert.Single(factory.Created);
            }

            Assert.DoesNotContain(notifications, snapshot => snapshot.State == PlaybackState.Playing);
        }
        finally
        {
            finishCleanup.TrySetResult();
            backend.StopHandler = null;
            backend.DisposeHandler = null;
        }

        if (cleanup != "success")
        {
            Assert.Equal(PlaybackStopStatus.Stopped, (await coordinator.StopAsync()).Status);
        }

        factory.Handler = null;
        Assert.Equal(PlaybackOpenStatus.Opened,
            (await coordinator.OpenAsync(new PlaybackOpenRequest("replacement"))).Status);
    }

    // 不向生产 API 暴露调度钩子；只有需要精确排队顺序的测试读取私有 gate。
    private static SemaphoreSlim GateFor(PlaybackCoordinator coordinator)
        => (SemaphoreSlim)typeof(PlaybackCoordinator)
            .GetField("_gate", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(coordinator)!;
}
