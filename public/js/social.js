let socialCuratedItems = [];
let socialInitDone = false;

function escapeSocialHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function initSocialTab() {
  if (!socialInitDone) {
    socialInitDone = true;
    await loadSocialFilterOptions();
  }
  loadSocialApiSettings();
}

async function loadSocialFilterOptions() {
  const evSel = document.getElementById('socialEventSelect');
  const clsSel = document.getElementById('socialClassSelect');
  try {
    const res = await apiCall('/api/album/media');
    if (res && res.status === 'success') {
      if (evSel) {
        const events = res.events || [];
        evSel.innerHTML = '<option value="">Latest Events (All)</option>' +
          events.map(e => `<option value="${escapeSocialHtml(e)}">${escapeSocialHtml(e)}</option>`).join('');
      }
      if (clsSel) {
        const classes = res.classes || [];
        clsSel.innerHTML = '<option value="">All Classes</option>' +
          classes.map(c => `<option value="${escapeSocialHtml(c)}">${escapeSocialHtml(c)}</option>`).join('');
      }
    }
  } catch (e) {}
}

async function runSocialAiCurate() {
  const ev = (document.getElementById('socialEventSelect') || {}).value || '';
  const cls = (document.getElementById('socialClassSelect') || {}).value || '';
  const maxCount = Number((document.getElementById('socialMaxCount') || {}).value || 6);
  const btn = document.getElementById('socialAiCurateBtn');
  const grid = document.getElementById('socialMediaGrid');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> AI Selecting Best Media...';
  }
  if (grid) {
    grid.innerHTML = '<div class="loading-recent"><div class="spinner"></div><p>AI is reviewing photos &amp; videos and writing Title, Description &amp; Tags...</p></div>';
  }

  try {
    const res = await apiCall('/api/social/ai-curate', 'POST', {
      eventName: ev,
      className: cls,
      maxCount
    });
    if (res && res.status === 'success') {
      socialCuratedItems = res.items || [];
      const titleEl = document.getElementById('socialTitle');
      const descEl = document.getElementById('socialDescription');
      const tagsEl = document.getElementById('socialTags');
      if (titleEl) titleEl.value = res.title || '';
      if (descEl) descEl.value = res.description || '';
      if (tagsEl) tagsEl.value = res.tags || '';
      renderSocialMediaGrid();
      const selCount = socialCuratedItems.filter(i => i.selected).length;
      showStatus(`AI selected ${selCount} best photo(s)/video(s) and wrote Title, Description & Tags!`, 'success');
    } else {
      if (grid) grid.innerHTML = `<p style="color:#dc2626;padding:12px;">${escapeSocialHtml((res && res.message) || 'Failed to curate media.')}</p>`;
      showStatus((res && res.message) || 'Failed to curate media.', 'error');
    }
  } catch (err) {
    if (grid) grid.innerHTML = `<p style="color:#dc2626;padding:12px;">Error: ${escapeSocialHtml(err.message)}</p>`;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-magic"></i> AI Select Best Photos/Videos &amp; Write Post';
    }
  }
}

function renderSocialMediaGrid() {
  const grid = document.getElementById('socialMediaGrid');
  const badge = document.getElementById('socialSelectedBadge');
  if (!grid) return;

  const selCount = socialCuratedItems.filter(i => i.selected).length;
  if (badge) badge.textContent = `${selCount} Selected`;

  if (socialCuratedItems.length === 0) {
    grid.innerHTML = '<p style="color:#64748b;padding:12px;">Click "AI Select Best Photos/Videos & Write Post" to scan event media.</p>';
    return;
  }

  grid.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:10px;">` +
    socialCuratedItems.map((it, idx) => {
      const isVid = it.mediaType === 'video';
      const checked = it.selected ? 'checked' : '';
      const borderCol = it.selected ? '#16a34a' : '#e2e8f0';
      return `
        <div onclick="toggleSocialMediaItem(${idx})" style="cursor:pointer;border:2px solid ${borderCol};border-radius:10px;overflow:hidden;background:#fff;box-shadow:0 2px 6px rgba(15,23,42,0.06);display:flex;flex-direction:column;">
          <div style="position:relative;height:130px;background:#0f172a;display:flex;align-items:center;justify-content:center;overflow:hidden;">
            <img src="${escapeSocialHtml(it.thumbUrl || it.fullUrl)}" alt="${escapeSocialHtml(it.fileName)}" style="width:100%;height:100%;object-fit:cover;">
            <span style="position:absolute;top:6px;left:6px;background:${it.selected ? '#16a34a' : 'rgba(15,23,42,0.75)'};color:#fff;padding:2px 7px;border-radius:999px;font-size:0.68rem;font-weight:800;">
              <input type="checkbox" ${checked} onclick="event.stopPropagation();toggleSocialMediaItem(${idx});" style="width:auto!important;height:auto!important;margin:0 3px 0 0!important;vertical-align:middle;">
              AI ${it.aiScore || 8}/10
            </span>
            ${isVid ? `<span style="position:absolute;top:6px;right:6px;background:#dc2626;color:#fff;padding:2px 7px;border-radius:999px;font-size:0.66rem;font-weight:800;"><i class="fas fa-video"></i> Video</span>` : ''}
          </div>
          <div style="padding:7px 8px;font-size:0.72rem;line-height:1.3;">
            <div style="font-weight:700;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeSocialHtml(it.eventName || '')}${it.className ? ' • ' + escapeSocialHtml(it.className) : ''}</div>
            <div style="color:#475569;margin-top:2px;">${escapeSocialHtml(it.aiReason || '')}</div>
          </div>
        </div>
      `;
    }).join('') +
  `</div>`;
}

function toggleSocialMediaItem(idx) {
  if (!socialCuratedItems[idx]) return;
  socialCuratedItems[idx].selected = !socialCuratedItems[idx].selected;
  renderSocialMediaGrid();
}

function getFullSocialCaptionText() {
  const title = ((document.getElementById('socialTitle') || {}).value || '').trim();
  const desc = ((document.getElementById('socialDescription') || {}).value || '').trim();
  const tags = ((document.getElementById('socialTags') || {}).value || '').trim();
  return [title, desc, tags].filter(Boolean).join('\n\n');
}

function copySocialCaption() {
  const full = getFullSocialCaptionText();
  if (!full) {
    showStatus('Nothing to copy yet. Run AI Select first.', 'warning');
    return;
  }
  navigator.clipboard.writeText(full).then(() => {
    showStatus('Copied Title, Description & Tags to clipboard!', 'success');
  });
}

async function downloadSelectedSocialMediaAndCopy() {
  const chosen = socialCuratedItems.filter(i => i.selected);
  if (chosen.length === 0) {
    showStatus('Please select at least one photo or video first.', 'warning');
    return;
  }
  const full = getFullSocialCaptionText();
  if (full) {
    try { await navigator.clipboard.writeText(full); } catch (e) {}
  }

  const btn = document.getElementById('socialDownloadAllBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Downloading ${chosen.length} file(s)...`;
  }
  try {
    let okCount = 0;
    for (let i = 0; i < chosen.length; i++) {
      const it = chosen[i];
      const fid = String(it.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const mType = it.mediaType === 'video' ? 'video' : 'photo';
      const url = fid ? `/api/public/drive-media/${fid}?type=${mType}` : (it.fullUrl || '');
      if (!url) continue;
      try {
        const resp = await fetch(url);
        if (!resp.ok) continue;
        const blob = await resp.blob();
        const ext = mType === 'video' ? 'mp4' : (blob.type.includes('png') ? 'png' : 'jpg');
        const safeBase = String(it.fileName || `success_school_${i + 1}`).replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${safeBase}.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        okCount++;
        await new Promise(r => setTimeout(r, 250));
      } catch (e) {}
    }
    showStatus(`Downloaded ${okCount} file(s) & copied Title, Description & Tags! Open Instagram / Facebook / Threads to post.`, 'success');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-download"></i> Download Best Media &amp; Copy Caption';
    }
  }
}

async function openNormalSocialSite(platform) {
  const full = getFullSocialCaptionText();
  if (full) {
    try { await navigator.clipboard.writeText(full); } catch (e) {}
  }
  const urls = {
    instagram: 'https://www.instagram.com/',
    facebook: 'https://www.facebook.com/',
    threads: 'https://www.threads.net/'
  };
  const target = urls[platform] || urls.instagram;
  window.open(target, '_blank', 'noopener');
  showStatus(`Caption copied! Paste (Ctrl+V) & upload your downloaded photos/videos on ${platform.charAt(0).toUpperCase() + platform.slice(1)}.`, 'info');
}

async function shareSelectedSocialNative() {
  const chosen = socialCuratedItems.filter(i => i.selected);
  if (chosen.length === 0) {
    showStatus('Please select at least one photo or video first.', 'warning');
    return;
  }
  const full = getFullSocialCaptionText();
  const title = ((document.getElementById('socialTitle') || {}).value || 'Success School, Indi').trim();
  if (full) {
    try { await navigator.clipboard.writeText(full); } catch (e) {}
  }
  if (!navigator.share) {
    showStatus('Direct app share is supported on mobile/Edge; downloading media & copying caption instead.', 'info');
    await downloadSelectedSocialMediaAndCopy();
    return;
  }
  try {
    const files = [];
    for (let i = 0; i < Math.min(chosen.length, 6); i++) {
      const it = chosen[i];
      const fid = String(it.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const mType = it.mediaType === 'video' ? 'video' : 'photo';
      const url = fid ? `/api/public/drive-media/${fid}?type=${mType}` : (it.fullUrl || '');
      if (!url) continue;
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      const ext = mType === 'video' ? 'mp4' : 'jpg';
      files.push(new File([blob], `success_school_${i + 1}.${ext}`, { type: blob.type || (mType === 'video' ? 'video/mp4' : 'image/jpeg') }));
    }
    if (files.length > 0 && navigator.canShare && navigator.canShare({ files })) {
      await navigator.share({ files, title, text: full });
    } else {
      await navigator.share({ title, text: full });
    }
  } catch (e) {
    if (e && e.name !== 'AbortError') {
      showStatus('Caption copied! Use Download Best Media & post directly.', 'info');
    }
  }
}

async function publishToSocialPlatforms() {
  const platforms = [];
  if (document.getElementById('socialPlatInstagram')?.checked) platforms.push('instagram');
  if (document.getElementById('socialPlatFacebook')?.checked) platforms.push('facebook');
  if (document.getElementById('socialPlatThreads')?.checked) platforms.push('threads');
  if (platforms.length === 0) {
    showStatus('Please select at least one platform (Instagram, Facebook, or Threads).', 'warning');
    return;
  }

  const chosen = socialCuratedItems.filter(i => i.selected);
  if (chosen.length === 0) {
    showStatus('Please select at least one photo or video to upload.', 'warning');
    return;
  }

  const title = ((document.getElementById('socialTitle') || {}).value || '').trim();
  const description = ((document.getElementById('socialDescription') || {}).value || '').trim();
  const tags = ((document.getElementById('socialTags') || {}).value || '').trim();
  const btn = document.getElementById('socialPublishBtn');
  const statusBox = document.getElementById('socialPublishResult');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Uploading to Platforms...';
  }
  if (statusBox) statusBox.innerHTML = '';

  try {
    const res = await apiCall('/api/social/publish', 'POST', {
      platforms,
      mediaItems: chosen.map(c => ({ fileId: c.fileId, mediaType: c.mediaType, fullUrl: c.fullUrl })),
      title,
      description,
      tags
    });
    const results = (res && res.results) || {};
    const html = Object.keys(results).map(p => {
      const r = results[p];
      const label = p.charAt(0).toUpperCase() + p.slice(1);
      return r && r.ok
        ? `<div style="padding:8px 12px;border-radius:8px;background:#dcfce7;color:#166534;font-size:0.82rem;font-weight:700;"><i class="fas fa-check-circle"></i> ${label}: Uploaded successfully (ID: ${escapeSocialHtml(r.id || 'OK')})</div>`
        : `<div style="padding:8px 12px;border-radius:8px;background:#fef2f2;color:#b91c1c;font-size:0.82rem;font-weight:700;"><i class="fas fa-exclamation-triangle"></i> ${label}: ${escapeSocialHtml((r && r.error) || 'Failed')}</div>`;
    }).join('');
    if (statusBox) statusBox.innerHTML = `<div style="display:flex;flex-direction:column;gap:6px;margin-top:10px;">${html}</div>`;
    if (res && res.status === 'success') {
      showStatus('Published to selected social platform(s)!', 'success');
    } else {
      showStatus('Some platforms returned errors. Check Meta API Settings below.', 'warning');
    }
  } catch (err) {
    showStatus('Upload error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-cloud-upload-alt"></i> Auto Upload to Selected Platforms';
    }
  }
}

function renderSocialCfgStatus(c) {
  const badge = document.getElementById('socialCfgTokenStatus');
  if (!badge || !c) return;
  badge.innerHTML = [
    `Facebook Token: <strong style="color:${c.hasFbToken ? '#15803d' : '#b91c1c'};">${c.hasFbToken ? 'Saved ✓' : 'Not Set'}</strong>`,
    `Instagram Token: <strong style="color:${c.hasIgToken ? '#15803d' : '#b91c1c'};">${c.hasIgToken ? 'Saved ✓' : 'Not Set'}</strong>`,
    `Threads Token: <strong style="color:${c.hasThreadsToken ? '#15803d' : '#b91c1c'};">${c.hasThreadsToken ? 'Saved ✓' : 'Not Set'}</strong>`
  ].join(' &bull; ');
}

async function loadSocialApiSettings() {
  try {
    const res = await apiCall('/api/social/config');
    if (res && res.status === 'success' && res.config) {
      const c = res.config;
      const fbId = document.getElementById('socialCfgFbPageId');
      const igId = document.getElementById('socialCfgIgUserId');
      const thId = document.getElementById('socialCfgThreadsUserId');
      const baseEl = document.getElementById('socialCfgBaseUrl');
      if (fbId) fbId.value = c.fbPageId || '';
      if (igId) igId.value = c.igUserId || '';
      if (thId) thId.value = c.threadsUserId || '';
      if (baseEl) baseEl.value = c.publicBaseUrl || 'https://successschoolindi.live';
      renderSocialCfgStatus(c);
    }
  } catch (e) {}
}

async function saveSocialApiSettings() {
  const btn = document.getElementById('socialCfgSaveBtn');
  const msgEl = document.getElementById('socialCfgSaveMsg');
  const showInline = (txt, isOk) => {
    if (msgEl) {
      msgEl.innerHTML = `<div style="margin-top:8px;padding:8px 12px;border-radius:8px;font-size:0.82rem;font-weight:700;background:${isOk ? '#dcfce7' : '#fef2f2'};color:${isOk ? '#166534' : '#b91c1c'};">${isOk ? '✓ ' : '⚠ '}${escapeSocialHtml(txt)}</div>`;
    }
    showStatus(txt, isOk ? 'success' : 'error');
  };

  const payload = {
    fbPageId: (document.getElementById('socialCfgFbPageId') || {}).value || '',
    fbAccessToken: (document.getElementById('socialCfgFbToken') || {}).value || '',
    igUserId: (document.getElementById('socialCfgIgUserId') || {}).value || '',
    igAccessToken: (document.getElementById('socialCfgIgToken') || {}).value || '',
    threadsUserId: (document.getElementById('socialCfgThreadsUserId') || {}).value || '',
    threadsAccessToken: (document.getElementById('socialCfgThreadsToken') || {}).value || '',
    publicBaseUrl: (document.getElementById('socialCfgBaseUrl') || {}).value || 'https://successschoolindi.live'
  };

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
  }
  try {
    const res = await apiCall('/api/social/config', 'POST', payload);
    if (res && res.status === 'success') {
      renderSocialCfgStatus(res.config);
      ['socialCfgFbToken', 'socialCfgIgToken', 'socialCfgThreadsToken'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      showInline('Meta / Social API credentials saved successfully!', true);
    } else {
      showInline((res && res.message) || 'Only Admin can save API credentials.', false);
    }
  } catch (err) {
    showInline('Failed to save settings: ' + (err.message || 'Server error'), false);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> Save Meta API Settings';
    }
  }
}
