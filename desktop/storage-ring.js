const ringTurn = 2 * Math.PI;
const ringStart = -Math.PI / 2;
const ringCenter = 140;

function ringPoint(radius, angle) {
  return `${(ringCenter + radius * Math.cos(angle)).toFixed(4)} ${(ringCenter + radius * Math.sin(angle)).toFixed(4)}`;
}

function ringArc(radius, start, end, sweep) {
  return `A ${radius} ${radius} 0 0 ${sweep} ${ringPoint(radius, (start + end) / 2)} A ${radius} ${radius} 0 0 ${sweep} ${ringPoint(radius, end)}`;
}

function ringWedge(inner, outer, start, end) {
  return `M ${ringPoint(outer, start)} ${ringArc(outer, start, end, 1)} L ${ringPoint(inner, end)} ${ringArc(inner, end, start, 0)} Z`;
}

function ringHousingDefs(id) {
  return `<linearGradient id="${id}-housing" x1=".14" y1="0" x2=".84" y2="1">
            <stop stop-color="#566f82"/>
            <stop offset=".24" stop-color="#293d4c"/>
            <stop offset=".48" stop-color="#17232f"/>
            <stop offset=".73" stop-color="#2e485a"/>
            <stop offset="1" stop-color="#0d1722"/>
          </linearGradient>
          <radialGradient id="${id}-well" cx=".42" cy=".28" r=".76">
            <stop stop-color="#172b40"/>
            <stop offset=".72" stop-color="#0b1a2a"/>
            <stop offset=".96" stop-color="#08111d"/>
            <stop offset="1" stop-color="#050b13"/>
          </radialGradient>`;
}

function ringHousing(id, inner, divider, gap) {
  const ticks = Array.from({ length: 60 }, (_, index) => {
    const angle = index / 60 * ringTurn;
    return `<path class="${index % 5 === 0 ? 'major' : ''}" d="M ${ringPoint(124, angle)} L ${ringPoint(index % 5 === 0 ? 130 : 127, angle)}"/>`;
  }).join('');
  return `<g class="storage-ring-frame" aria-hidden="true">
          <circle cx="140" cy="140" r="${inner-2}" fill="url(#${id}-well)"/>
          <circle class="storage-ring-recess" cx="140" cy="140" r="${inner-1}"/>
          <circle class="storage-ring-rail" cx="140" cy="140" r="${inner-3.3}"/>
          <circle cx="140" cy="140" r="116.5" stroke="url(#${id}-housing)" stroke-width="12"/>
          <circle class="storage-ring-rail" cx="140" cy="140" r="122.3"/>
          <circle class="storage-ring-recess" cx="140" cy="140" r="111.1"/>
          <circle class="storage-ring-rail" cx="140" cy="140" r="112.6"/>
          <g class="storage-ring-housing-joints">
            ${Array.from({length:8}, (_,index) => {
              const angle=(index+.5)*ringTurn/8;
              return `<path d="M ${ringPoint(115,angle)} L ${ringPoint(121,angle)}"/>`;
            }).join('')}
          </g>
          ${divider !== null ? `<circle cx="140" cy="140" r="${divider}" stroke="url(#${id}-housing)" stroke-width="${gap-1}"/>
            <circle class="storage-ring-gap" cx="140" cy="140" r="${divider}"/>` : ''}
          <g class="storage-ring-ticks">${ticks}</g>
        </g>`;
}

function ringEnergy(id, kind, key, paths, [x, y, centerColor, edgeColor]) {
  const filled = paths.filter(Boolean);
  if (!filled.length) return null;
  const effectId = `${id}-${key}-energy`;
  return {
    defs: `<clipPath id="${effectId}-window">${filled.map(d => `<path d="${d}"/>`).join('')}</clipPath>
      <radialGradient id="${effectId}-light" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="102">
        <stop stop-color="${centerColor}" stop-opacity=".94"/>
        <stop offset=".43" stop-color="${centerColor}" stop-opacity=".70"/>
        <stop offset=".76" stop-color="${edgeColor}" stop-opacity=".27"/>
        <stop offset="1" stop-color="${edgeColor}" stop-opacity="0"/>
      </radialGradient>`,
    markup: `<g class="${kind}-ring-energy ${key}" aria-hidden="true" clip-path="url(#${effectId}-window)">
      <circle cx="140" cy="140" r="114" fill="url(#${effectId}-light)"/>
    </g>`
  };
}

function storageVolumeSector(volume, group, id, inner, outer, start, end, pin) {
  const percent = usagePercent(volume);
  const fillEnd = start + (end - start) * clamp(percent) / 100;
  const filledPath = fillEnd > start ? ringWedge(inner, outer, start, fillEnd) : '';
  const label = `${volume.mount} · ${group.name} · 总容量 ${storageCapacity(volume.total)} · 已用 ${percent === null ? '未知' : `${storageCapacity(volume.used)}（${num(clamp(percent), 1)}%）`}`;
  const track = inner === outer ? '' : `<path class="storage-ring-track" d="${ringWedge(inner, outer, start, end)}" fill="url(#${id}-${group.key}-track)"/>
    ${filledPath ? `<path class="storage-ring-fill" d="${filledPath}" fill="url(#${id}-${group.key}-fill)"/>` : ''}
    <path class="storage-ring-seam" d="M ${ringPoint(inner, start)} L ${ringPoint(outer, start)}"/>`;
  const system = group.key === 'system';
  const edgeRadius = system ? inner - 1.5 : outer + 1.5;
  const [pinX, pinY] = pin?.split(' ') ?? [];
  const target = pin === null
    ? `<path class="storage-ring-spill" aria-hidden="true" fill="url(#${id}-${group.key}-spill)" d="${ringWedge(system ? inner - 27 : outer, system ? inner : outer + 29, start, end)}"/>
      <path class="storage-ring-highlight" aria-hidden="true" d="M ${ringPoint(edgeRadius, start)} ${ringArc(edgeRadius, start, end, 1)}"/>
      <path class="storage-ring-hit" d="${ringWedge(inner, outer, start, end)}"/>`
    : `${inner === outer ? '' : `<path class="storage-ring-leader" d="M ${ringPoint(system ? inner : outer, (start + end) / 2)} L ${pin}"/>`}
      <circle class="storage-ring-spill" aria-hidden="true" fill="url(#${id}-pin-${group.key}-spill)" cx="${pinX}" cy="${pinY}" r="18"/>
      <circle class="storage-ring-pin" cx="${pinX}" cy="${pinY}" r="4"/>
      <circle class="storage-ring-highlight" aria-hidden="true" cx="${pinX}" cy="${pinY}" r="6"/>
      <path class="storage-ring-hit storage-ring-pin-hit" d="M ${pin} h .01"/>`;
  const markup = `<g class="storage-ring-volume ${group.key}" tabindex="0" role="button" ${storageVolumeAttributes(volume.mount, label)}>${track}${target}</g>`;
  return {markup, filledPath};
}

function storageGroupSectors(group, id, inner, outer) {
  const system = group.key === 'system';
  const radius = (inner + outer) / 2;
  const items = group.volumes.map(volume => {
    const span = volume.total > 0 ? ringTurn * volume.total / group.total : 0;
    return { volume, span, small: span * radius < 12 };
  });
  const pinned = items.filter(item => item.small);
  // Center the small system sectors under their markers at twelve o'clock.
  const visualOrder = system ? [...pinned, ...items.filter(item => !item.small)] : items;
  let angle = ringStart - (system ? pinned.reduce((sum, item) => sum + item.span, 0) / 2 : 0);
  for (const item of visualOrder) {
    item.start = angle;
    angle += item.span;
  }

  const pinRadius = system ? inner - 7 : outer + 9;
  const pinAngles = new Map();
  if (system) {
    pinned.forEach((item, index) => {
      pinAngles.set(item, ringStart + (index - (pinned.length - 1) / 2) * 17 / pinRadius);
    });
  } else {
    const slotCount = Math.max(pinned.length, Math.floor(ringTurn * pinRadius / 17));
    const slots = new Set(Array.from({ length: slotCount }, (_, slot) => slot));
    for (const item of pinned) {
      const ideal = (item.start + item.span / 2 - ringStart) / ringTurn * slotCount;
      const distance = slot => Math.min(Math.abs(slot - ideal), slotCount - Math.abs(slot - ideal));
      const nearest = [...slots].reduce((best, slot) => distance(slot) < distance(best) ? slot : best);
      slots.delete(nearest);
      pinAngles.set(item, ringStart + ringTurn * nearest / slotCount);
    }
  }
  return items.map(item => {
    const { volume, span, start } = item;
    const pin = item.small ? ringPoint(pinRadius, pinAngles.get(item)) : null;
    return storageVolumeSector(volume, group, id, inner, span > 0 ? outer : inner, start, start + span, pin);
  });
}

function storageRing(server) {
  const groups = storageVolumeGroups(server.storage ?? []).map(group => ({
    ...group,
    total: group.volumes.reduce((sum, volume) => sum + (volume.total > 0 ? volume.total : 0), 0)
  }));
  const [system, data] = groups;
  const total = system.total + data.total;
  if (!total) return '';
  const volumes = groups.flatMap(group => group.volumes);
  const measured = volumes.filter(volume => usagePercent(volume) !== null);
  const used = measured.reduce((sum, volume) => sum + volume.used, 0);
  const measuredTotal = measured.reduce((sum, volume) => sum + volume.total, 0);
  const usageLabel = measuredTotal && measured.length < volumes.length ? '已测卷已用' : '已用';
  const capacityLabel = volumes.every(volume => volume.total > 0) ? '总容量' : '已知容量';
  const inner = 73, outer = 110, gap = 8;
  const both = system.total > 0 && data.total > 0;
  // Compress the larger-to-smaller capacity ratio. Equal capacities keep equal areas.
  const smallerShare = 1 / (2 + Math.log10(Math.max(system.total, data.total) / Math.min(system.total, data.total)));
  const systemShare = system.total <= data.total ? smallerShare : 1 - smallerShare;
  // Solve for the band boundaries using squared radii and excluding the gap.
  const weightedGap = systemShare * gap;
  const divide = Math.sqrt(inner ** 2 + systemShare * (outer ** 2 - inner ** 2 - gap ** 2) + weightedGap ** 2) - weightedGap;
  const id = 'storage-ring-' + Array.from(server.alias, c => c.codePointAt(0).toString(16)).join('-');
  const bands = [
    { ...system, inner, outer: both ? divide : outer, light: [87, 181, '#ffe6ff', '#ed76fc'],
      track: ['#080d16','#473559','#2a1c3c','#322442','#0b0d17'],
      fill: ['#1e112e','#7137ba','#dab1ff','#9751d8','#1b1029'] },
    { ...data, inner: both ? divide + gap : inner, outer, light: [187, 70, '#e0ffff', '#5ee7ff'],
      track: ['#071018','#28475a','#142b3a','#263e50','#08111a'],
      fill: ['#082031','#207dad','#a5f5ff','#2aa8d5','#081c2d'] }
  ].map(band => ({ ...band, sectors: storageGroupSectors(band, id, band.inner, band.outer) }));
  const energy = bands.map(({key, sectors, light}) =>
    ringEnergy(id, 'storage', key, sectors.map(sector => sector.filledPath), light)).filter(Boolean);
  const [value, unit] = storageCapacity(total).split(' ');
  const usage = measuredTotal ? `${num(clamp(100 * used / measuredTotal), 1)}%` : '—';
  return `<section class="storage-ring-panel" aria-label="存储">
    <div class="storage-ring-header"><span>存储</span>
      <span class="storage-ring-key">${groups.filter(group => group.volumes.length).map(group => `<span class="${group.key}">${group.name}</span>`).join('')}</span>
    </div>
    <div class="storage-ring-body">
      <svg class="storage-ring-svg" viewBox="0 0 280 280" aria-label="逐卷存储容量与占用">
        <defs>
          ${ringHousingDefs(id)}
          ${bands.filter(band => band.total > 0).map(band => ['track','fill'].map(layer => `
          <radialGradient id="${id}-${band.key}-${layer}" gradientUnits="userSpaceOnUse"
            cx="${ringCenter}" cy="${ringCenter}" r="${band.outer}"
            fx="${ringCenter}" fy="${ringCenter}" fr="${band.inner}">
            ${[0,.19,.48,.72,1].map((offset,index) => `<stop offset="${offset}" stop-color="${band[layer][index]}"/>`).join('')}
          </radialGradient>`).join('')).join('')}
          <radialGradient id="${id}-system-spill" gradientUnits="userSpaceOnUse" cx="140" cy="140" r="73">
            <stop offset=".63" stop-color="#bc76ff" stop-opacity="0"/>
            <stop offset=".83" stop-color="#bc76ff" stop-opacity=".12"/>
            <stop offset="1" stop-color="#cf91ff" stop-opacity=".53"/>
          </radialGradient>
          <radialGradient id="${id}-data-spill" gradientUnits="userSpaceOnUse" cx="140" cy="140" r="139">
            <stop offset=".79" stop-color="#6dd9f4" stop-opacity=".52"/>
            <stop offset=".89" stop-color="#58c9ec" stop-opacity=".15"/>
            <stop offset="1" stop-color="#58c9ec" stop-opacity="0"/>
          </radialGradient>
          ${[['system','#cf91ff'],['data','#6dd9f4']].map(([key,color]) => `<radialGradient id="${id}-pin-${key}-spill">
            <stop offset=".25" stop-color="${color}" stop-opacity=".56"/>
            <stop offset=".56" stop-color="${color}" stop-opacity=".18"/>
            <stop offset="1" stop-color="${color}" stop-opacity="0"/>
          </radialGradient>`).join('')}
          ${energy.map(layer => layer.defs).join('')}
        </defs>
        ${ringHousing(id, inner, both ? divide + gap / 2 : null, gap)}
        ${bands.flatMap(band => band.sectors.map(sector => sector.markup)).join('')}
        ${energy.map(layer => layer.markup).join('')}
        <g class="storage-ring-numbers" role="img" aria-label="${capacityLabel} ${value} ${unit} · ${usageLabel} ${usage}">
          <text x="140" y="141" class="storage-ring-capacity">${value} <tspan>${unit}</tspan></text>
          <text x="140" y="164" class="storage-ring-usage">${usageLabel} ${usage}</text>
        </g>
      </svg>
    </div>
    <div class="storage-ring-tooltip" role="tooltip" hidden></div>
  </section>`;
}
