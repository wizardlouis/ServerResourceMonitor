function gpuRingBand(band, percent, start, end, id) {
  const { type, inner, outer, inward } = band;
  const unavailable = !Number.isFinite(percent);
  const fillEnd = start + (end - start) * clamp(percent) / 100;
  const channel = ringWedge(inner, outer, start, end);
  const filledPath = fillEnd > start ? ringWedge(inner, outer, start, fillEnd) : '';
  const radius = (inner + outer) / 2;
  const edge = inward ? inner - 1.5 : outer + 1.5;
  const spill = inward ? ringWedge(inner - 27, inner, start, end) : ringWedge(outer, outer + 29, start, end);
  const markup = `<g class="gpu-ring-band ${type}">
    <path class="gpu-ring-track" fill="url(#${id}-${type}-track)" d="${channel}"/>
    ${unavailable ? `<path class="gpu-ring-unknown" d="M ${ringPoint(radius, start)} ${ringArc(radius, start, end, 1)}"/>` : ''}
    ${filledPath ? `<g class="gpu-ring-emitter"><path class="gpu-ring-fill" d="${filledPath}"/>
      <path class="gpu-ring-optic" fill="url(#${id}-${type}-optic)" d="${filledPath}"/></g>` : ''}
    <path class="ring-spill" aria-hidden="true" mask="url(#${id}-${type}-spill-mask)" d="${spill}"/>
    <path class="ring-highlight" aria-hidden="true" d="M ${ringPoint(edge, start)} ${ringArc(edge, start, end, 1)}"/>
  </g>`;
  return {markup, filledPath};
}

function gpuRingBandDefs(id, { type, inner, outer, inward }) {
  const trackColors = ['#080e17', '#324755', '#1b2b3a', '#2c4151', '#080f19'];
  const opticOpacities = [.88, .42, .73, .07, .82];
  const opticColors = ['#050b15', '#091724', '#e7fcff', '#d4f3ff', '#040b14'];
  const radius = inward ? inner : outer + 29;
  const fade = inward ? [[(inner - 27) / inner, 0], [.84, .13], [1, .59]]
    : [[outer / radius, .59], [(outer + 14) / radius, .13], [1, 0]];
  return `${['track', 'optic'].map(layer => `<radialGradient id="${id}-${type}-${layer}" gradientUnits="userSpaceOnUse"
      cx="140" cy="140" fx="140" fy="140" fr="${inner}" r="${outer}">
      ${[0, .19, .48, .72, 1].map((offset, index) => `<stop offset="${offset}"
        stop-color="${layer === 'track' ? trackColors[index] : opticColors[index]}"
        stop-opacity="${layer === 'track' ? 1 : opticOpacities[index]}"/>`).join('')}
    </radialGradient>`).join('')}
    <radialGradient id="${id}-${type}-spill" gradientUnits="userSpaceOnUse" cx="140" cy="140" r="${radius}">
      ${fade.map(([offset, opacity]) => `<stop offset="${offset}" stop-color="white" stop-opacity="${opacity}"/>`).join('')}
    </radialGradient>
    <mask id="${id}-${type}-spill-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="280" height="280" style="mask-type:alpha">
      <circle cx="140" cy="140" r="${radius}" fill="url(#${id}-${type}-spill)"/>
    </mask>`;
}

function gpuRingSummary(gpus) {
  const measuredUtil = gpus.filter(gpu => Number.isFinite(gpu.util));
  const measuredMemory = gpus.filter(gpu => usagePercent(gpu) !== null);
  const used = measuredMemory.reduce((sum, gpu) => sum + gpu.used, 0);
  const capacity = measuredMemory.reduce((sum, gpu) => sum + gpu.total, 0);
  const readings = [
    { type: 'utilization', y: 112, totalLabel: 'GPU 总利用率', partialLabel: 'GPU 利用率 · 已测', count: measuredUtil.length,
      percent: measuredUtil.reduce((sum, gpu) => sum + clamp(gpu.util), 0) / measuredUtil.length },
    { type: 'memory', y: 157, totalLabel: '总显存占用', partialLabel: '显存占用 · 已测', count: measuredMemory.length,
      percent: used / capacity * 100 }
  ];
  return `<g class="gpu-ring-numbers" text-anchor="middle">${readings.map(reading => {
    const partial = reading.count > 0 && reading.count < gpus.length;
    const label = partial ? reading.partialLabel : reading.totalLabel;
    const value = reading.count ? `${num(clamp(reading.percent), 1)}%` : '—';
    const accessibleValue = reading.count ? value : '未知';
    const coverage = partial ? ` · 已测 ${reading.count}/${gpus.length} 张卡` : '';
    return `<g class="gpu-ring-summary ${reading.type}" role="img" aria-label="${reading.totalLabel} ${accessibleValue}${coverage}">
      <text class="gpu-ring-label" x="140" y="${reading.y}" aria-hidden="true">${label}</text>
      <text class="gpu-ring-value" x="140" y="${reading.y + 22}" aria-hidden="true">${value}</text>
    </g>`;
  }).join('')}</g>`;
}

function gpuSharedRing(alias, gpus) {
  const id = 'gpu-ring-' + Array.from(alias, c => c.codePointAt(0).toString(16)).join('-');
  const span = ringTurn / gpus.length;
  const gap = Math.min(.024, span / 10);
  const bands = [
    { type: 'memory', inner: 93, outer: 110, inward: false, light: [187, 70, '#eaffff', '#72ddff'] },
    { type: 'utilization', inner: 73, outer: 85, inward: true, light: [87, 190, '#fff6e5', '#d9d3c8'] }
  ];
  const sectors = gpus.map((gpu, index) => {
    const center = ringStart + index * span;
    const start = center - span / 2 + gap;
    const end = center + span / 2 - gap;
    const memory = usagePercent(gpu);
    const label = gpuTelemetryTitle(gpu, memory);
    const [x, y] = ringPoint(127, center).split(' ');
    const readings = bands.map(band => gpuRingBand(band, band.inward ? gpu.util : memory, start, end, id));
    const markup = `<g class="gpu-ring-sector" tabindex="0" role="img" data-gpu-sector="${esc(gpu.index)}"
      aria-label="${esc(label)}" style="--lamp:${utilizationColor(gpu.util)}">
      ${readings.map(reading => reading.markup).join('')}
      <text class="gpu-ring-index" x="${x}" y="${y}">#${esc(gpu.index)}</text>
      <path class="gpu-ring-hit" d="${ringWedge(70, 136, start, end)}"/>
    </g>`;
    return {readings, markup};
  });
  const energy = bands.map(({type, light}, index) =>
    ringEnergy(id, 'gpu', type, sectors.map(sector => sector.readings[index].filledPath), light)).filter(Boolean);
  return `<div class="gpu-ring-panel">
    <svg class="gpu-dual-ring" viewBox="0 0 280 280" aria-label="逐卡 GPU 利用率和显存占用">
      <defs>${ringHousingDefs(id)}${bands.map(band => gpuRingBandDefs(id, band)).join('')}${energy.map(layer => layer.defs).join('')}</defs>
      ${ringHousing(id, 73, 89, 8)}
      ${sectors.map(sector => sector.markup).join('')}
      ${energy.map(layer => layer.markup).join('')}
      ${gpuRingSummary(gpus)}
    </svg>
    <div class="gpu-ring-tooltip" role="tooltip" hidden></div>
  </div>`;
}
