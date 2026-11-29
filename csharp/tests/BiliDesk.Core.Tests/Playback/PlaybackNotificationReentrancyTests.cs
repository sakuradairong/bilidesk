using BiliDesk.Core.Playback;

namespace BiliDesk.Core.Tests.Playback;

public sealed class PlaybackNotificationReentrancyTests
{
    private static readonly TimeSpan GuardTimeout = TimeSpan.FromSeconds(5);

    [Theory]
    [InlineData("stop", false)]
    [InlineData("open", false)]
    [InlineData("dispose", false)]
    [InlineData("stop", true)]
    [InlineData("open", true)]
    [InlineData("dispose", true)]
    public async Task FactoryEvent_DeferredUntilGateReleased_AllowsSynchronousReentry(
        string operation, bool publishOnAnotherThread)
    {
        var factory = new FakePlaybackBackendFactory();
        var creating = false;
        factory.Handler = async (context, backend, _) =>
        {
            Volatile.Write(ref creating, true);
            var progress = new PlaybackEvent(context.SessionId, PlaybackEventKind.Progress, 1, 10);
            if (publishOnAnotherThread)
            {
                await Task.Run(() => context.Events.Publish(progress));
            }
            else
            {
                context.Events.Publish(progress);
            }

            Volatile.Write(ref creating, false);
            return backend;
        };
        var coordinator = new PlaybackCoordinator(factory, new ManualPlaybackTimeProvider());
        var callbackDuringCreation = false;
        var reentered = false;
        Exception? callbackError = null;
        var observed = new List<PlaybackSnapshot>();
        coordinator.SnapshotChanged += snapshot =>
        {
            if (snapshot.PositionSeconds != 1 || reentered)
            {
                return;
            }

            reentered = true;
            callbackDuringCreation = Volatile.Read(ref creating);
            try
            {
                _ = coordinator.Snapshot;
                _ = coordinator.CurrentSessionId;
                factory.Handler = null;
                Task nested = operation switch
                {
                    "open" => coordinator.OpenAsync(new PlaybackOpenRequest("reentrant")),
                    "dispose" => coordinator.DisposeAsync().AsTask(),
                    _ => coordinator.StopAsync(),
                };
                Blocking.Await(nested.WaitAsync(GuardTimeout));
            }
            catch (Exception ex)
            {
                // 订阅者异常由协调器隔离，因此在测试线程明确检查，避免假阳性。
                callbackError = ex;
            }
        };
        coordinator.SnapshotChanged += observed.Add;

        // 防止旧实现的同步 Create -> Publish -> 回调阻塞测试调用线程。
        var opened = await Task.Run(() => coordinator.OpenAsync(new PlaybackOpenRequest("first")))
            .WaitAsync(GuardTimeout + GuardTimeout);

        Assert.Null(callbackError);
        Assert.False(callbackDuringCreation);
        Assert.True(reentered);
        Assert.Equal(PlaybackOpenStatus.Opened, opened.Status);
        Assert.Equal(operation == "open" ? PlaybackState.Playing : PlaybackState.Idle, coordinator.Snapshot.State);
        Assert.Equal(observed.Select(item => item.Revision).Order(), observed.Select(item => item.Revision));
        Assert.Equal(observed.Count, observed.Select(item => item.Revision).Distinct().Count());
        Assert.Equal(new[] { PlaybackState.Opening, PlaybackState.Opening, PlaybackState.Playing },
            observed.Take(3).Select(item => item.State));
        Assert.Equal(coordinator.Snapshot.Revision, observed[^1].Revision);
        await coordinator.DisposeAsync();
    }
}
