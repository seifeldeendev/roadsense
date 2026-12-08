import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabBarSpace } from '@/views/components/navigation';
import { ErrorState, LoadingState, Screen } from '@/views/components/ui';
import { spacing } from '@/views/theme/tokens';
import { ActiveAlertsSheet, ReportSheet } from '../../components/drive/DriveActionSheets';
import { DriveBottomBar } from '../../components/drive/DriveBottomBar';
import { DriveMap } from '../../components/drive/DriveMap';
import { MapOptionsSheet, SoundSheet } from '../../components/drive/DriveSettingsSheets';
import { DriveTopOverlay } from '../../components/drive/DriveTopOverlay';
import { MapFab } from '../../components/drive/MapFab';
import { PinPickerOverlay } from '../../components/drive/PinPickerOverlay';
import { PlannerDropdown } from '../../components/drive/PlannerDropdown';
import { ReportBanner } from '../../components/drive/ReportBanner';
import { RouteSummaryCard } from '../../components/drive/RouteSummaryCard';
import { SpeedReadout } from '../../components/drive/SpeedReadout';
import { useDriveControlsViewModel } from '@/viewmodels/drive/useDriveControlsViewModel';
import { useDriveMapViewModel } from '@/viewmodels/drive/useDriveMapViewModel';
import { useDriveModeViewModel } from '@/viewmodels/drive/useDriveModeViewModel';
import { useTripPlannerViewModel } from '@/viewmodels/drive/useTripPlannerViewModel';

export default function DriveModeScreen() {
  const vm = useDriveModeViewModel();
  const map = useDriveMapViewModel();
  const controls = useDriveControlsViewModel();
  const planner = useTripPlannerViewModel();
  const insets = useSafeAreaInsets();
  const tabBarSpace = useTabBarSpace();

  if (vm.isLoading || map.isLoading) {
    return (
      <Screen>
        <LoadingState label="Loading cameras and hazards…" />
      </Screen>
    );
  }
  if (vm.error !== null) {
    return (
      <Screen>
        <ErrorState message={vm.error} onRetry={vm.retry} />
      </Screen>
    );
  }

  // Planning happens on this screen, over the same map, like a ride-hailing home screen.
  const showsRouteCard = planner.mode === 'route' && planner.destination !== null && !vm.isDriving;
  const showsDriveControls = planner.mode === 'idle' || planner.mode === 'route';

  return (
    <View className="flex-1 bg-canvas">
      <DriveMap
        {...map}
        hazards={map.activeHazards}
        recentreSignal={controls.recentreSignal}
        onOpenHazard={controls.openHazard}
        onCenterChange={planner.mode === 'pin' ? planner.onPinMove : undefined}
        onRegionChange={map.onRegionChange}
      />

      {showsDriveControls ? (
        <>
          <DriveTopOverlay
            topInset={insets.top}
            showSearch={!showsRouteCard}
            quickPlaces={vm.isDriving ? [] : planner.quickPlaces}
            onChoosePlace={planner.choose}
            showLimitSign={controls.showLimitSign}
            limitKmh={vm.hasLimit ? vm.limitKmh : null}
            over={vm.status === 'over'}
            soundMode={controls.soundMode}
            onGoTo={planner.openSearch}
            onSound={() => controls.openSheet('sound')}
            onOptions={() => controls.openSheet('options')}
            onRecentre={controls.recentre}
          />
          <View pointerEvents="box-none" className="absolute left-lg right-lg gap-md" style={{ bottom: tabBarSpace + spacing.md }}>
            <View pointerEvents="box-none" className="flex-row items-end justify-between">
              {controls.showSpeedometer ? <SpeedReadout speedKmh={vm.speedKmh} status={vm.status} /> : <View />}
              {/* Black only while driving, so the idle screen keeps a single black CTA. */}
              <MapFab icon="plus" accessibilityLabel="New alert" primary={vm.isDriving} onPress={() => controls.openSheet('report')} />
            </View>
            <ReportBanner message={vm.driverWarning} />
            <ReportBanner message={vm.feedback} />
            {showsRouteCard && planner.destination !== null ? (
              <RouteSummaryCard
                destinationName={planner.destination.name}
                isRouting={planner.isRouting}
                error={planner.routeError}
                durationLabel={planner.durationLabel}
                detailLabel={planner.detailLabel}
                alerts={planner.alerts}
                onStart={vm.start}
                onOpenInGoogleMaps={planner.openInGoogleMaps}
                onClose={planner.close}
              />
            ) : (
              <DriveBottomBar
                roadName={controls.roadName}
                alertsAhead={controls.showAlertsAhead ? controls.activeAlerts.length : null}
                isDriving={vm.isDriving}
                onOpenAlerts={() => controls.openSheet('alerts')}
                onStart={vm.start}
                onStop={vm.stop}
              />
            )}
          </View>
        </>
      ) : null}

      {planner.mode === 'pin' ? (
        <PinPickerOverlay topInset={insets.top} bottomInset={tabBarSpace} label={planner.pinLabel} onBack={planner.back} onConfirm={planner.confirmPin} />
      ) : null}
      {planner.mode === 'search' ? (
        <PlannerDropdown
          topInset={insets.top}
          originLabel={planner.originLabel}
          query={planner.query}
          sections={planner.sections}
          searchNotice={planner.searchNotice}
          onQueryChange={planner.setQuery}
          onChoose={planner.choose}
          onSetOnMap={planner.openPin}
          onClose={planner.back}
        />
      ) : null}

      <SoundSheet visible={controls.sheet === 'sound'} soundMode={controls.soundMode} onChoose={controls.chooseSoundMode} onClose={controls.closeSheet} />
      <MapOptionsSheet
        visible={controls.sheet === 'options'}
        satellite={controls.satellite}
        showTraffic={controls.showTraffic}
        northUp={controls.northUp}
        onSatellite={controls.setSatellite}
        onTraffic={controls.setShowTraffic}
        onNorthUp={controls.setNorthUp}
        onOpenAppearance={controls.openAppearance}
        onClose={controls.closeSheet}
      />
      <ReportSheet
        visible={controls.sheet === 'report'}
        reportTypes={vm.reportTypes}
        onReport={(type) => {
          controls.closeSheet();
          vm.onReport(type);
        }}
        onClose={controls.closeSheet}
      />
      <ActiveAlertsSheet visible={controls.sheet === 'alerts'} alerts={controls.activeAlerts} onOpenAlert={controls.openAlert} onClose={controls.closeSheet} />
    </View>
  );
}
