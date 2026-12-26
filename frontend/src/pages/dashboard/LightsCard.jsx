import { useCallback, useEffect, useId, useState } from 'react';
import { Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { lightsApi } from '@/api/lights.api';
import { Card } from '@/components/ui';
import { ROUTES } from '@/constants/routes';
import { usePolling } from '@/hooks/usePolling';
import { useSmooth } from '@/hooks/useSmooth';
import { byArea, formatEnergy, formatWatts } from '@/pages/lights/lightParts';
import { cn } from '@/utils/cn';

const RANGES = ['24h', '7d', '30d'];
const LABEL_EVERY = { '24h': 6, '7d': 1, '30d': 7 };
const BLUE = '#2382E6';
const TEAL = '#3E8E93';
const COLOURS = ['#E8814F', '#5CC8B4', '#5AA2F0', '#B58CF0', '#E9B949', '#EC7FA6'];
const ROW = 56;
const GAP = 12;
const INSET = 6;

const glow = colour => ({
  borderColor: colour,
  boxShadow: `0 0 12px ${colour}66, inset 0 0 10px ${colour}26`,
});

// Ribbons from the total to each area, as in the Shelly app; dashes run along the middle.
function Flow({ areas }) {
  const { t } = useTranslation();
  const id = useId();
  const watts = useSmooth(areas.map(a => a.watts));
  const total = watts.reduce((sum, w) => sum + w, 0);
  const height = areas.length * (ROW + GAP) - GAP;
  const source = Math.min(height, 150);
  const scale = total ? (source - 2 * INSET) / total : 0;
  let from = (height - source) / 2 + INSET;
  return (
    <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,3fr)_minmax(0,4fr)] items-center rounded-lg bg-[#021322] p-4 text-white">
      <div
        style={{ minHeight: source, ...glow(TEAL) }}
        className="relative flex flex-col justify-center rounded-xl border bg-gradient-to-br from-[#2C6A70] to-[#1F3C66] p-3"
      >
        <p className="text-xs text-white/80">{t('lights.energy.all')}</p>
        <p className="w-fit text-xl font-extrabold tabular-nums" dir="ltr">
          {formatWatts(total)}
        </p>
      </div>
      <svg
        aria-hidden="true"
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        style={{ height }}
        className="w-full rtl:-scale-x-100"
      >
        {areas.map(({ area }, i) => {
          const size = watts[i] * scale;
          if (size < 0.1) return null;
          const colour = COLOURS[i % COLOURS.length];
          const end = Math.min(Math.max(size, 3), ROW * 0.42);
          const to = i * (ROW + GAP) + (ROW - end) / 2;
          const top = from;
          from += size;
          return (
            <g key={area}>
              <linearGradient id={`${id}${i}`} x1="0" x2="1">
                <stop offset="0" stopColor={TEAL} />
                <stop offset="1" stopColor={colour} />
              </linearGradient>
              <path
                d={`M0 ${top}C50 ${top} 50 ${to} 100 ${to}V${to + end}C50 ${to + end} 50 ${top + size} 0 ${top + size}Z`}
                fill={`url(#${id}${i})`}
                fillOpacity="0.7"
              />
              <path
                d={`M0 ${top + size / 2}C50 ${top + size / 2} 50 ${to + end / 2} 100 ${to + end / 2}`}
                fill="none"
                stroke="#fff"
                strokeOpacity="0.9"
                strokeWidth="1.5"
                strokeDasharray="4 10"
                vectorEffect="non-scaling-stroke"
                className="animate-flow-dash"
              />
            </g>
          );
        })}
      </svg>
      <ul className="space-y-3">
        {areas.map(({ area }, i) => (
          <li
            key={area}
            style={{ height: ROW, ...glow(COLOURS[i % COLOURS.length]) }}
            className="flex flex-col justify-center rounded-xl border bg-white/10 px-3 text-sm"
          >
            <span className="truncate">{area}</span>
            <b className="w-fit tabular-nums" dir="ltr">
              {formatWatts(watts[i])}
            </b>
          </li>
        ))}
      </ul>
    </div>
  );
}

// 1, 2 or 5 times a power of ten, so the scale has 2 to 5 lines.
const stepFor = max => {
  const unit = 10 ** Math.floor(Math.log10(max / 2));
  return [1, 2, 5, 10].map(n => n * unit).find(step => max / step <= 5);
};

function EnergyBars({ energy }) {
  const { t, i18n } = useTranslation();
  const { bars, range, totalWh } = energy;
  if (!totalWh) return <p className="text-sm text-muted">{t('lights.energy.none')}</p>;
  const max = Math.max(...bars.map(b => b.wh));
  const step = stepFor(max);
  const top = Math.ceil(max / step) * step;
  const lines = [...Array(Math.round(top / step) + 1).keys()].map(i => i * step);
  const label = at =>
    range === '24h'
      ? new Date(at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
      : new Date(at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });
  return (
    <div className="ps-14">
      <div className="relative h-44">
        {lines.map(line => (
          <div
            key={line}
            aria-hidden="true"
            style={{ bottom: `${(line / top) * 100}%` }}
            className="absolute inset-x-0 border-t border-line"
          >
            <span
              dir="ltr"
              className="absolute end-full me-2 -translate-y-1/2 whitespace-nowrap text-[10px] text-muted"
            >
              {formatEnergy(line)}
            </span>
          </div>
        ))}
        <div
          key={range}
          className="absolute inset-0 flex items-end gap-1"
          role="list"
          aria-label={t('lights.energy.used')}
        >
          {bars.map((b, i) => (
            <div
              key={b.at}
              role="listitem"
              aria-label={`${label(b.at)}: ${formatEnergy(b.wh)}`}
              title={`${label(b.at)}: ${formatEnergy(b.wh)}`}
              className="flex h-full min-w-0 flex-1 items-end justify-center"
            >
              <div
                className="w-full max-w-3 origin-bottom animate-grow-up rounded-t-full transition-[height] duration-700"
                style={{
                  background: BLUE,
                  height: `${(b.wh / top) * 100}%`,
                  minHeight: b.wh ? 3 : 0,
                  animationDelay: `${i * 15}ms`,
                }}
              />
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="mt-1 flex h-4 gap-1 text-[10px] text-muted">
        {bars.map((b, i) => (
          <span key={b.at} className="min-w-0 flex-1 whitespace-nowrap">
            {i % LABEL_EVERY[range] === 0 ? label(b.at) : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

export function LightsCard() {
  const { t } = useTranslation();
  const [lights, setLights] = useState([]);
  const [energy, setEnergy] = useState(null);
  const [range, setRange] = useState('24h');

  // An extra on the dashboard: when it cannot load it keeps the last data or stays hidden.
  const loadLights = useCallback(
    () =>
      lightsApi.list().then(
        r => setLights(r.lights),
        () => {},
      ),
    [],
  );
  useEffect(() => {
    loadLights();
  }, [loadLights]);
  usePolling(loadLights, { interval: 15000 });

  const loadEnergy = useCallback(() => lightsApi.energy(range).then(setEnergy, () => {}), [range]);
  useEffect(() => {
    let current = true;
    lightsApi.energy(range).then(
      r => current && setEnergy(r),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [range]);
  usePolling(loadEnergy, { interval: 60000 });

  if (!lights.length) return null;
  const notMetered = lights.filter(l => !l.metered).length;

  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <Zap aria-hidden="true" className="size-5 text-warning-fg" />
          {t('lights.energy.title')}
        </h2>
        <Link to={ROUTES.LIGHTS} className="text-sm font-semibold text-primary-ink hover:underline">
          {t('lights.energy.open')}
        </Link>
      </div>
      <Flow areas={byArea(lights)} />
      <div className="mb-3 mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <div>
          <p className="text-xs text-muted">{t('lights.energy.used')}</p>
          <p className="w-fit text-xl font-extrabold text-ink" dir="ltr">
            {energy ? formatEnergy(energy.totalWh) : '—'}
          </p>
        </div>
        <div role="group" aria-label={t('lights.energy.range')} className="flex gap-1">
          {RANGES.map(r => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-semibold',
                range === r ? 'bg-primary-soft text-primary-ink' : 'text-muted hover:text-ink',
              )}
            >
              {t(`lights.energy.${r}`)}
            </button>
          ))}
        </div>
      </div>
      {energy ? <EnergyBars energy={energy} /> : null}
      {notMetered ? (
        <p className="mt-3 text-xs text-muted">
          {t('lights.energy.notMetered', { n: notMetered })}
        </p>
      ) : null}
    </Card>
  );
}
