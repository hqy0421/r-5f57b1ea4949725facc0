import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { Quadrat } from '../design/plan';
import { readDeviceFix } from '../marking/device';
import { cellPosition, distanceMeters, trainingFix, type Fix, type Origin } from '../marking/origin';
import { Action, Panel } from './controls';
import { ui } from './theme';

export function MarkingScreen({ quadrat, origin, busy, onMark }: {
  quadrat: Quadrat; origin?: Origin; busy: boolean; onMark: (fix: Fix) => void;
}) {
  const [fix, setFix] = useState<Fix>();
  const [locating, setLocating] = useState(false);
  const [warning, setWarning] = useState('');
  const pending = useRef(false);

  async function locate() {
    if (pending.current) return;
    pending.current = true;
    setLocating(true);
    setWarning('');
    setFix(undefined);
    try {
      setFix(await readDeviceFix());
    } catch (error) {
      setWarning(error instanceof Error ? error.message : 'Location is unavailable.');
    } finally {
      pending.current = false;
      setLocating(false);
    }
  }

  return <>
    <Text style={ui.title}>Quadrat origin</Text>
    <Panel>
      <Text style={ui.subtitle}>{quadrat.label}</Text>
      <Text style={ui.text}>Planned center {quadrat.center.latitude.toFixed(5)}, {quadrat.center.longitude.toFixed(5)}</Text>
      {origin ? <>
        <Text style={ui.bold}>Marked · {origin.id}</Text>
        <Text style={ui.text}>{origin.fix.latitude.toFixed(6)}, {origin.fix.longitude.toFixed(6)} · ±{origin.fix.accuracyM.toFixed(1)} m · {origin.fix.source}</Text>
        <Text style={ui.text}>{origin.fix.takenAt}</Text>
        {quadrat.cells.map((cell) => {
          const projected = cellPosition(origin, cell);
          return <View key={cell.id} style={ui.separator}>
            <Text style={ui.bold}>{cell.id} · {cell.eastM} m E, {cell.northM} m N</Text>
            <Text style={ui.text}>{projected.latitude.toFixed(6)}, {projected.longitude.toFixed(6)}</Text>
          </View>;
        })}
      </> : <>
        <Text style={ui.text}>Confirm a fix within {quadrat.toleranceM} m of the planned center with accuracy of 12 m or better.</Text>
        <Action label={locating ? 'Locating…' : 'Get device location'} disabled={busy || locating} onPress={() => { void locate(); }} />
        <Action label="Use training location" disabled={busy || locating} onPress={() => {
          setWarning('');
          setFix(trainingFix(quadrat, new Date().toISOString()));
        }} />
        {warning ? <Text accessibilityRole="alert" style={ui.notice}>{warning}</Text> : null}
        {fix && <>
          <Text style={ui.bold}>{fix.source} · ±{fix.accuracyM.toFixed(1)} m</Text>
          <Text style={ui.text}>{fix.latitude.toFixed(6)}, {fix.longitude.toFixed(6)} · {distanceMeters(quadrat.center, fix).toFixed(1)} m from plan</Text>
          <Action label="Confirm quadrat origin" disabled={busy} onPress={() => onMark(fix)} />
        </>}
      </>}
    </Panel>
  </>;
}
