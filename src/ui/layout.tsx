import { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import type { SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { fieldGeoJson } from '../marking/geodata';
import { buildSurveyMap, stackMarkers, type MapPoint, type SurveyMap } from '../marking/layout';
import { directionForRoute, walkOrder, type RouteScope } from '../marking/route';
import type { CellStage } from '../operations/progress';
import { Action, Panel, Picker } from './controls';
import { palette, ui } from './theme';

const colours: Record<CellStage, string> = {
  missing: '#526159',
  conflict: '#803e19',
  observed: '#286748',
  reviewed: '#263e70',
};
const labels: Record<CellStage, string> = {
  missing: 'Missing',
  conflict: 'Unresolved',
  observed: 'Observed',
  reviewed: 'Reviewed',
};
const scopes: readonly { id: RouteScope; label: string }[] = [
  { id: 'missing', label: 'Missing cells' },
  { id: 'conflict', label: 'Unresolved cells' },
  { id: 'all', label: 'All cells' },
];

export function LayoutScreen({ plan, state, visitId, onSample, onError }: {
  plan: SurveyPlan;
  state: Snapshot;
  visitId: string;
  onSample: (cellId: string) => void;
  onError: (message: string) => void;
}) {
  const [selected, setSelected] = useState<string>();
  const [layer, setLayer] = useState('*');
  const [scope, setScope] = useState<RouteScope>('missing');
  const [start, setStart] = useState('*');
  const map = useMemo(() => buildSurveyMap(plan, state, visitId), [plan, state, visitId]);
  // Slot points always carry slotId and sit at the final effective cell after an
  // approved replacement; backupPoints are the still-unassigned pre-listed pool.
  const slotPoints = layer === '*' ? map.points : map.points.filter((point) => point.stratumId === layer);
  const poolPoints = layer === '*' ? map.backupPoints : map.backupPoints.filter((point) => point.stratumId === layer);
  const filtered = [...slotPoints, ...poolPoints];
  const current = filtered.find((point) => point.id === selected) ?? filtered[0];
  const selectedGroup = map.groups.find((group) => group.id === layer);
  const progress = {
    effective: slotPoints.filter((point) => point.status === 'observed' || point.status === 'reviewed').length,
    missing: slotPoints.filter((point) => point.status === 'missing').length,
    unresolved: slotPoints.filter((point) => point.status === 'conflict').length,
  };
  const route = useMemo(() => walkOrder(map.points, scope, start === '*' ? undefined : start,
    layer === '*' ? undefined : layer), [layer, map.points, scope, start]);
  return <>
    <Panel>
      <Text style={ui.title}>Field layout</Text>
      <Text style={ui.text}>{map.quadratId} · North is up · Offsets are in metres</Text>
      {!map.recorded && <Text style={ui.notice}>Mark the quadrat to see absolute positions.</Text>}
      <Picker label="Stratum" choices={[{ id: '*', label: 'All strata' }, ...map.groups]}
        value={layer} onChange={setLayer} />
      <FieldDiagram map={map} filtered={filtered} current={current} onSelect={setSelected} />
      <Text accessibilityLiveRegion="polite" style={ui.text}>
        {selectedGroup?.label ?? 'All strata'} · {progress.effective} effective · {progress.missing} missing · {progress.unresolved} unresolved
      </Text>
      <Action label="Share internal layout (GeoJSON)" disabled={!map.recorded || filtered.length === 0} onPress={() => {
        void Share.share({ message: JSON.stringify(fieldGeoJson(map, visitId, filtered), null, 2) })
          .catch((error: unknown) => onError(error instanceof Error ? error.message : 'Unable to share the layout.'));
      }} />
      {current && <>
        <Picker label="Cell" choices={filtered.map((point) => ({
          id: point.id,
          label: `${point.id}${point.slotId && point.slotId !== point.id ? ` (slot ${point.slotId})` : ''}${!point.slotId && point.role === 'backup' ? ' · backup' : ''}`,
        }))}
          value={current.id} onChange={setSelected} />
        <SelectedPoint point={current} />
        <Action label={`Open ${current.id} for sampling`} disabled={!map.recorded}
          onPress={() => onSample(current.id)} />
      </>}
    </Panel>
    <Panel>
      <Text style={ui.subtitle}>Suggested walk order</Text>
      <Text style={ui.text}>Distances are straight lines between planned positions. Check terrain before moving.</Text>
      <Picker label="Stops" choices={scopes} value={scope} onChange={(value) => {
        const selectedScope = scopes.find((item) => item.id === value);
        if (selectedScope) setScope(selectedScope.id);
      }} />
      <Picker label="Start" choices={[{ id: '*', label: 'Quadrat origin' },
        ...map.points.map((point) => ({ id: point.id, label: point.id }))]}
        value={start} onChange={setStart} />
      {route.legs.length === 0 && <Text style={ui.text}>No cells match this route.</Text>}
      {route.legs.map((leg, index) => <View key={leg.stop.id} style={ui.separator}>
        <Text style={ui.bold}>{index + 1}. {leg.stop.id} · {labels[leg.stop.status]}</Text>
        <Text style={ui.text}>
          {directionForRoute(route.legs[index - 1]?.stop ?? route.start, leg.stop)} · {leg.distanceM.toFixed(1)} m leg
        </Text>
        <Text style={ui.text}>{leg.elapsedM.toFixed(1)} m from route start</Text>
      </View>)}
      {route.legs.length > 0 && <Text style={ui.bold}>
        {route.distanceM.toFixed(1)} m to last stop · {route.returnM.toFixed(1)} m back to start
      </Text>}
    </Panel>
  </>;
}

function FieldDiagram({ map, filtered, current, onSelect }: {
  map: SurveyMap;
  filtered: readonly MapPoint[];
  current: MapPoint | undefined;
  onSelect: (id: string) => void;
}) {
  return <>
    <View style={styles.plot}>
      <Text style={styles.north}>↑ N</Text>
      {stackMarkers(filtered).map((group) => {
        const point = group.points.find((item) => item.id === current?.id) ?? group.points[0]!;
        const label = group.points.length > 1 ? `${group.points.length} cells` : point.id;
        const caption = group.points.map((item) => item.id).join(', ');
        const poolBackup = point.role === 'backup' && !point.slotId;
        return <Pressable key={caption} accessibilityRole="button" accessibilityLabel={caption}
          accessibilityState={{ selected: point.id === current?.id }}
          onPress={() => {
            const index = group.points.findIndex((item) => item.id === current?.id);
            onSelect(group.points[(index + 1) % group.points.length]!.id);
          }}
          style={[styles.marker, {
            left: `${group.x}%`,
            top: `${group.y}%`,
            backgroundColor: poolBackup ? palette.white : colours[point.status],
            borderColor: poolBackup ? palette.ochre : palette.white,
          }, point.id === current?.id && styles.active]}>
          <Text style={[styles.markerText, poolBackup && styles.poolMarkerText]}>{label}</Text>
        </Pressable>;
      })}
    </View>
    <Text style={ui.text}>
      Planned extent {map.metresAcross.toFixed(1)} × {map.metresTall.toFixed(1)} m · {map.occupied} distinct positions
    </Text>
    <Text style={ui.text}>
      Solid markers are planned slots shown at their final effective cell after an approved replacement;
      hollow ochre markers are pre-listed backup cells not yet assigned to a slot.
    </Text>
    {map.points.length > map.occupied &&
      <Text style={ui.text}>Several cells share a position. Tap its marker to cycle through them.</Text>}
  </>;
}

function SelectedPoint({ point }: { point: MapPoint }) {
  const text = point.latitude == null || point.longitude == null
    ? 'Absolute position unavailable'
    : `Latitude ${point.latitude.toFixed(6)} · Longitude ${point.longitude.toFixed(6)}`;
  const provenance = point.slotId && point.slotId !== point.id
    ? `Planned slot ${point.slotId} is estimated from this backup cell${point.replacementId ? ` via ${point.replacementId}` : ''}.`
    : point.role === 'backup'
      ? 'Pre-listed same-stratum backup cell, not currently assigned to a slot.'
      : 'Planned sample cell.';
  return <View style={ui.separator}>
    <Text style={ui.bold}>{point.id} · {labels[point.status]}</Text>
    <Text style={ui.text}>{provenance}</Text>
    <Text style={ui.text}>{directionForRoute({ eastM: 0, northM: 0 }, point)} from plan origin</Text>
    <Text style={ui.text}>{text}</Text>
  </View>;
}

const styles = StyleSheet.create({
  plot: {
    aspectRatio: 1,
    backgroundColor: palette.parchment,
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: 10,
  },
  north: {
    position: 'absolute',
    top: 7,
    left: 9,
    color: palette.forest,
    fontWeight: '700',
  },
  marker: {
    position: 'absolute',
    transform: [{ translateX: -22 }, { translateY: -22 }],
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    borderWidth: 2,
    borderColor: palette.white,
    padding: 4,
  },
  active: { borderColor: palette.ink, zIndex: 1 },
  markerText: { color: palette.white, fontWeight: '700' },
  poolMarkerText: { color: palette.ochre },
});
