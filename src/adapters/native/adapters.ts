import type SomnibusNative from '../../../modules/somnibus-native';

import type { AlarmProgram, AudioRoute } from '@/domain/alarm/types';
import type {
  AlarmPlayer,
  AlarmPlayerEvent,
  AudioRouteMonitor,
  DeviceInfo,
  DeviceInfoProvider,
  NativeAlarmSource,
  PermissionKind,
  PermissionStatus,
  PermissionsGateway,
  PreviewRequest,
  RestoredTrip,
  SafetyNetScheduler,
  TrackingError,
  TrackingSession,
  TripStatusPresenter,
  TripTracker,
  Unsubscribe,
} from '@/domain/ports';
import type { EpochMs } from '@/domain/shared/time';
import type { LocationFix } from '@/domain/trigger/types';
import type { TripStatus } from '@/domain/trip/types';

import {
  fromNativeActiveTrip,
  fromNativeAlarmEvent,
  fromNativeFix,
  toNativeProgram,
  toNativeSession,
  toNativeStatus,
  toNativeVibration,
} from './mappers';

/** Forme du module natif, dérivée du contrat figé (import de type uniquement : rien n'est chargé ici). */
export type SomnibusNativeApi = typeof SomnibusNative;

const unsubscribeOf =
  (subscription: { remove(): void }): Unsubscribe =>
  () =>
    subscription.remove();

export class NativeTripTracker implements TripTracker {
  constructor(private readonly native: SomnibusNativeApi) {}

  start(session: TrackingSession): Promise<void> {
    return this.native.startTrip(toNativeSession(session));
  }

  stop(): Promise<void> {
    return this.native.stopTrip();
  }

  async restore(): Promise<RestoredTrip | null> {
    const active = await this.native.getActiveTrip();
    if (active === null) return null;
    const restored = fromNativeActiveTrip(active);
    if (restored === null) {
      // Trajet natif illisible : on le nettoie plutôt que de laisser une alarme orpheline.
      await this.native.stopTrip();
    }
    return restored;
  }

  onFix(listener: (fix: LocationFix) => void): Unsubscribe {
    return unsubscribeOf(
      this.native.addListener('onLocation', (fix) => listener(fromNativeFix(fix))),
    );
  }

  onNativeAlarm(
    listener: (event: { readonly source: NativeAlarmSource; readonly at: EpochMs }) => void,
  ): Unsubscribe {
    return unsubscribeOf(this.native.addListener('onNativeAlarm', (event) => listener(event)));
  }

  onError(listener: (error: TrackingError) => void): Unsubscribe {
    return unsubscribeOf(this.native.addListener('onTrackingError', (error) => listener(error)));
  }
}

export class NativeAlarmPlayer implements AlarmPlayer {
  constructor(private readonly native: SomnibusNativeApi) {}

  play(program: AlarmProgram): Promise<void> {
    return this.native.playAlarm(toNativeProgram(program));
  }

  stop(): Promise<void> {
    return this.native.stopAlarm();
  }

  preview(request: PreviewRequest): Promise<void> {
    return this.native.preview(
      request.vibration ? toNativeVibration(request.vibration) : null,
      request.sound
        ? {
            soundId: request.sound.soundId,
            volume: request.sound.volume,
            route: request.sound.route,
          }
        : null,
      request.durationMs,
    );
  }

  stopPreview(): Promise<void> {
    return this.native.stopPreview();
  }

  onEvent(listener: (event: AlarmPlayerEvent) => void): Unsubscribe {
    return unsubscribeOf(
      this.native.addListener('onAlarmEvent', (event) => listener(fromNativeAlarmEvent(event))),
    );
  }
}

export class NativeAudioRouteMonitor implements AudioRouteMonitor {
  constructor(private readonly native: SomnibusNativeApi) {}

  current(): Promise<AudioRoute> {
    return this.native.getAudioRoute();
  }

  mediaVolume(): Promise<number> {
    return this.native.getMediaVolume();
  }

  onChange(listener: (route: AudioRoute) => void): Unsubscribe {
    return unsubscribeOf(this.native.addListener('onAudioRouteChange', (route) => listener(route)));
  }
}

export class NativeSafetyNetScheduler implements SafetyNetScheduler {
  constructor(private readonly native: SomnibusNativeApi) {}

  schedule(at: EpochMs, title: string, body: string): Promise<void> {
    return this.native.scheduleSafetyNet(at, title, body);
  }

  cancel(): Promise<void> {
    return this.native.cancelSafetyNet();
  }
}

/** Android : notification persistante du service. iOS : Live Activity (no-op natif pour l'instant). */
export class NativeTripStatusPresenter implements TripStatusPresenter {
  constructor(private readonly native: SomnibusNativeApi) {}

  show(status: TripStatus): Promise<void> {
    return this.native.updateTripStatus(toNativeStatus(status));
  }

  update(status: TripStatus): Promise<void> {
    return this.native.updateTripStatus(toNativeStatus(status));
  }

  end(): Promise<void> {
    return this.native.endTripStatus();
  }
}

export class NativePermissionsGateway implements PermissionsGateway {
  constructor(private readonly native: SomnibusNativeApi) {}

  status(kind: PermissionKind): Promise<PermissionStatus> {
    return this.native.getPermissionStatus(kind);
  }

  request(kind: PermissionKind): Promise<PermissionStatus> {
    return this.native.requestPermission(kind);
  }

  openSettings(kind: PermissionKind): Promise<void> {
    return this.native.openPermissionSettings(kind);
  }
}

export class NativeDeviceInfoProvider implements DeviceInfoProvider {
  constructor(private readonly native: SomnibusNativeApi) {}

  async get(): Promise<DeviceInfo> {
    const info = await this.native.getDeviceInfo();
    return { platform: info.platform, osVersion: info.osVersion, manufacturer: info.manufacturer };
  }
}
