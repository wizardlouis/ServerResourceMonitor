const storageGroups = [
  { key: 'system', name: '系统卷' },
  { key: 'data', name: '数据卷' }
];

function storageVolumeGroups(volumes) {
  return storageGroups.map(group => ({
    ...group,
    volumes: volumes.filter(volume => volume.group === group.key)
      .sort((a, b) => a.mount.localeCompare(b.mount, 'zh-CN', { numeric: true }))
  }));
}

function storageVolumeAttributes(mount, label) {
  return `data-storage-volume="${esc(mount).replace(/\r/g, '&#13;')}" aria-label="${esc(label)}" aria-description="点击复制路径，按住 Shift 点击追加路径"`;
}

function storageCapacity(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes >= 2 ** 40) return `${num(bytes / 2 ** 40, 2)} TiB`;
  if (bytes >= 2 ** 30) return `${gib(bytes).replace(/\.0$/, '')} GiB`;
  return `${num(bytes / 2 ** 20, 1).replace(/\.0$/, '')} MiB`;
}

function storageTank(volume, groupName) {
  const percent = usagePercent(volume);
  const fill = clamp(percent);
  const usage = percent === null ? '—' : `${num(fill, 1)}%`;
  const total = storageCapacity(volume.total);
  const mountName = volume.mount.split('/').filter(Boolean).at(-1) || '/';
  const label = `${volume.mount} · ${groupName} · 总容量 ${total} · 已用 ${percent === null ? '未知' : usage}`;
  return `<button type="button" class="storage-tank${percent === null ? ' unavailable' : ''}" ${storageVolumeAttributes(volume.mount, label)} title="${esc(volume.mount)}">
    <span class="storage-vessel" aria-hidden="true">
      <span class="storage-cavity"><i class="storage-fill" style="height:${fill}%"${fill === 0 ? ' hidden' : ''}></i></span>
      <i class="storage-glass"></i>
    </span>
    <span class="storage-mount">${esc(mountName)}</span>
    <span class="storage-reading"><span class="storage-total">${total}</span><strong class="storage-usage">${usage}</strong></span>
  </button>`;
}

function storageTanks(volumes) {
  const groups = storageVolumeGroups(volumes).filter(group => group.volumes.length);
  if (!groups.length) return '';
  return `<div class="storage-row">${groups.map(group => `<div class="storage-group">
    <h3>${group.name}</h3><div class="storage-grid" data-storage-group="${group.key}">
    ${group.volumes.map(volume => storageTank(volume, group.name)).join('')}</div>
  </div>`).join('')}</div>`;
}
