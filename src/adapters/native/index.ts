import {
  NativeAlarmPlayer,
  NativeAudioRouteMonitor,
  NativeDeviceInfoProvider,
  NativePermissionsGateway,
  NativeSafetyNetScheduler,
  NativeTripStatusPresenter,
  NativeTripTracker,
  type SomnibusNativeApi,
} from './adapters';

export * from './adapters';
export * from './mappers';

export interface NativeAdapters {
  readonly tracker: NativeTripTracker;
  readonly alarmPlayer: NativeAlarmPlayer;
  readonly audioRoutes: NativeAudioRouteMonitor;
  readonly safetyNet: NativeSafetyNetScheduler;
  readonly statusPresenter: NativeTripStatusPresenter;
  readonly permissions: NativePermissionsGateway;
  readonly deviceInfo: NativeDeviceInfoProvider;
  readonly native: SomnibusNativeApi;
}

export function createNativeAdapters(native: SomnibusNativeApi): NativeAdapters {
  return {
    native,
    tracker: new NativeTripTracker(native),
    alarmPlayer: new NativeAlarmPlayer(native),
    audioRoutes: new NativeAudioRouteMonitor(native),
    safetyNet: new NativeSafetyNetScheduler(native),
    statusPresenter: new NativeTripStatusPresenter(native),
    permissions: new NativePermissionsGateway(native),
    deviceInfo: new NativeDeviceInfoProvider(native),
  };
}
