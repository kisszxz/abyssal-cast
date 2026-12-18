// 青溪别院 2.0 交互控制器
// 完整承接：5 级庭院成长与永久扩容、点灯免费扩至 6 尾、扩建预览与确认弹窗、自由换景（不降容）、
// 独立免费「撒饵」模式（点鱼优先看详情、点水面落米粒聚鱼约 4 秒散开、退出恢复原涟漪）、
// 按外观懒加载 + 600ms 淡入切景 + 失败回退原图、点鱼改昵称、装饰开关与静观模式。

import { ART_ASSETS } from '../config/artAssets.js';
import { POND_TIERS, POND_DECORATIONS, getPondTier } from '../config/pond.js';
import { isSpecialVariant, getVariantMeta } from '../config/variants.js';
import { getFishById, RARITY_META } from '../config/fish.js';
import { getWaterById } from '../config/waters.js';
import { perfProfile } from '../engine/perf.js';
import { PondSimulation } from '../engine/pondSim.js';
import { PondRenderer } from '../render/pondRenderer.js';
import {
  preloadPondAssets,
  preloadPondSceneBackdrop,
  getPondSceneBackdropEntry,
  getPondSceneBackdropUrl,
  getVariantFishThumbUrl,
  isFishThumbFacingLeft,
} from '../render/assetLoader.js';
import { getFishIllustrationUrl } from '../render/fishArtist.js';
import { ICONS, weatherIcon } from './icons.js';

function formatCatchDate(ts) {
  if (!ts) return '未知时辰';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const LAMP_EXPAND_NOTICE = '古灯初明，活水入院。如今可养六尾。';

export class PondUIController {
  constructor(stateManager, audio, callbacks) {
    this.sm = stateManager;
    this.audio = audio;
    this.callbacks = callbacks || {};

    this.elOverlay = document.getElementById('pond-overlay');
    this.elViewport = document.getElementById('pond-viewport');
    this.elFrame = document.getElementById('pond-frame');
    this.elCanvas = document.getElementById('pond-canvas');
    this.elTitleBadge = document.getElementById('pond-title-badge');
    this.elCountBadge = document.getElementById('pond-count-badge');
    this.elWeatherBadge = document.getElementById('pond-weather-badge');
    this.elEmptyHint = document.getElementById('pond-empty-hint');
    this.elFeedHint = document.getElementById('pond-feed-hint');
    this.elFeedBtn = document.getElementById('btn-pond-feed');
    this.elLoading = document.getElementById('pond-loading');
    this.elFishCard = document.getElementById('pond-fish-card');
    this.elDrawer = document.getElementById('pond-drawer');
    this.elDrawerBody = document.getElementById('pond-drawer-body');
    this.elModal = document.getElementById('pond-modal');
    this.elModalTitle = document.getElementById('pond-modal-title');
    this.elModalBody = document.getElementById('pond-modal-body');

    this.sim = new PondSimulation(ART_ASSETS.scenes.pond.qingxi.fallbackConfig);
    this.renderer = new PondRenderer(this.elCanvas, this.sim);

    this.active = false;
    this.viewOnly = false; // 静观模式（隐藏全部 UI）
    this.feedMode = false; // 独立免费「撒饵」模式
    this.modalMode = null; // null | 'upgrade' | 'scenes'
    this.upgradeBusy = false;

    this.bgReady = false;
    this.bgFailed = false;
    this.loadedSceneLevel = null;
    this.openToken = 0;
    this.sceneLoadToken = 0;
    this.editingRename = false;
    this.selectedInstanceId = null;
    this.rafId = null;
    this.lastTs = 0;

    this.bindEvents();
  }

  bindEvents() {
    document.getElementById('btn-pond-back')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onReturnTown?.();
    });

    document.getElementById('btn-pond-manage')?.addEventListener('click', () => {
      this.audio.playJig();
      this.closeFishCard();
      this.closeModal();
      this.openDrawer();
    });

    this.elFeedBtn?.addEventListener('click', () => {
      this.audio.playJig();
      this.setFeedMode(!this.feedMode, { announce: true });
    });

    document.getElementById('btn-pond-bags')?.addEventListener('click', () => {
      this.audio.playJig();
      this.close();
      this.callbacks.onOpenBags?.();
    });

    document.getElementById('btn-pond-zen')?.addEventListener('click', () => {
      this.audio.playJig();
      this.enterZenMode();
    });

    document.getElementById('btn-pond-drawer-close')?.addEventListener('click', () => {
      this.closeDrawer();
    });

    document.getElementById('btn-pond-modal-close')?.addEventListener('click', () => {
      this.closeModal();
    });

    this.elModal?.addEventListener('click', (e) => {
      if (e.target === this.elModal) this.closeModal();
    });

    // 画布点击：
    // 1) 静观模式首击仅恢复界面
    // 2) 弹窗/抽屉打开时点空白先收起
    // 3) 点鱼永远优先查看详情（含撒饵模式）
    // 4) 点空白水域：撒饵模式落米粒聚鱼；普通模式恢复纯涟漪
    this.elCanvas?.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.audio.unlock();

      if (this.viewOnly) {
        this.exitZenMode();
        return;
      }
      if (this.modalMode) {
        this.closeModal();
        return;
      }
      if (!this.elDrawer.classList.contains('hidden')) {
        this.closeDrawer();
        return;
      }
      if (!this.bgReady && !this.bgFailed) return;

      const rect = this.elCanvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      const hit = this.sim.hitTest(nx, ny);
      if (hit) {
        this.selectedInstanceId = hit.instanceId;
        this.sim.selectedInstanceId = hit.instanceId;
        this.editingRename = false;
        this.sim.spawnRipple(hit.x, hit.y, 0.068, perfProfile.lowPower);
        this.audio.playJig();
        this.renderFishCard();
      } else {
        this.closeFishCard();
        if (this.feedMode) {
          const dropRes = this.sim.dropBaitCluster(nx, ny, { lowPower: perfProfile.lowPower });
          this.audio.tone(dropRes.dropped ? 540 : 440, 0.075, 'sine', 0.055, 0);
        } else {
          this.sim.spawnRipple(nx, ny, 0.065, perfProfile.lowPower);
          this.audio.tone(440, 0.07, 'sine', 0.045, 0);
        }
      }
    });

    window.addEventListener('resize', () => {
      if (this.active) this.fitFrame();
    });

    window.addEventListener('keydown', (e) => {
      if (this.active && e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.viewOnly) this.exitZenMode();
        else if (this.modalMode) this.closeModal();
        else if (!this.elDrawer.classList.contains('hidden')) this.closeDrawer();
        else if (this.selectedInstanceId) this.closeFishCard();
        else if (this.feedMode) this.setFeedMode(false);
        else {
          this.close();
          this.callbacks.onReturnTown?.();
        }
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!this.active) return;
      if (document.hidden) {
        this.stopLoop();
      } else {
        this.startLoop();
      }
    });
  }

  isOpen() {
    return this.active;
  }

  setFeedMode(enabled, { announce = false } = {}) {
    this.feedMode = Boolean(enabled);
    if (this.elFeedBtn) {
      this.elFeedBtn.classList.toggle('is-active', this.feedMode);
      this.elFeedBtn.innerHTML = `${ICONS.kitWheat}<span>${this.feedMode ? '停撒饵' : '撒饵'}</span>`;
    }
    if (this.elFeedHint) {
      this.elFeedHint.classList.toggle('hidden', !this.feedMode || this.viewOnly);
    }
    if (this.feedMode) {
      this.closeDrawer();
      this.closeModal();
    }
    if (announce) {
      this.callbacks.onToast?.(
        this.feedMode ? '已开启免费撒饵：轻点池面落米粒，附近游鱼将聚拢约 4 秒' : '已退出撒饵，轻点水面恢复涟漪'
      );
    }
  }

  open() {
    this.active = true;
    this.viewOnly = false;
    this.editingRename = false;
    this.selectedInstanceId = null;
    this.sim.selectedInstanceId = null;
    this.modalMode = null;
    this.upgradeBusy = false;
    this.setFeedMode(false);
    const token = ++this.openToken;

    this.elOverlay.classList.remove('hidden', 'is-zen');
    this.elDrawer.classList.add('hidden');
    this.elFishCard.classList.add('hidden');
    this.elModal?.classList.add('hidden');

    const wth = this.callbacks.getWeather?.();
    this.audio.setWeatherAmbience?.(wth?.id || 'sunny');
    this.audio.setSceneMode?.('water');

    const sceneLevel = this.sm.getPondSceneLevel();
    this.sim.setSceneTier(getPondTier(sceneLevel));

    // 检查当前外观底图是否已 decode 就绪
    const bgEntry = getPondSceneBackdropEntry(sceneLevel);
    const fbEntry = sceneLevel > 0 && bgEntry.failed ? getPondSceneBackdropEntry(0) : null;
    const readyEntry = bgEntry.ready && bgEntry.img && !bgEntry.failed ? bgEntry : fbEntry?.ready && fbEntry.img ? fbEntry : null;
    this.bgReady = Boolean(readyEntry);
    this.bgFailed = Boolean(bgEntry.failed && (!fbEntry || fbEntry.failed));
    if (readyEntry?.img) {
      this.renderer.activeBgImg = readyEntry.img;
      this.renderer.prevBgImg = null;
      this.loadedSceneLevel = sceneLevel;
    }
    this.syncLoadingBanner();

    this.syncFromState();
    this.fitFrame();
    this.startLoop();

    // 旧档点灯补发首次提示
    if (this.sm.consumePondLampExpandNotice()) {
      this.audio.playCatchFanfare(true);
      this.callbacks.onToast?.(LAMP_EXPAND_NOTICE);
    }

    preloadPondAssets({ priority: 'high', sceneLevel }).then(({ bgOk, img, fallbackUsed, config }) => {
      if (!this.active || token !== this.openToken) return;
      this.bgReady = Boolean(bgOk);
      this.bgFailed = !bgOk;
      if (img) {
        this.renderer.transitionBackdrop(img);
        this.loadedSceneLevel = sceneLevel;
      }
      if (config) {
        this.sim.setConfig(config);
        this.sim.setSceneTier(getPondTier(this.sm.getPondSceneLevel()));
        this.sim.syncFishes(this.sm.getPondState().fishes);
      }
      this.syncLoadingBanner();
      if (!bgOk) {
        this.callbacks.onToast?.('庭院底图加载失败，仍可使用放养管理与小院背箱');
      } else if (fallbackUsed) {
        this.callbacks.onToast?.('新庭院画卷加载失败，已回退原青溪小池（容量不受影响）');
      }
    });
  }

  /** 按当前外观懒加载底图，解码完成后平滑 600ms 淡入；失败回退原图，容量不变 */
  loadSceneBackdrop(sceneLevel, { announceFallback = true } = {}) {
    const lv = Math.max(0, Math.floor(Number(sceneLevel) || 0));
    const token = ++this.sceneLoadToken;
    this.sim.setSceneTier(getPondTier(lv));

    const entry = getPondSceneBackdropEntry(lv);
    if (entry.ready && entry.img && !entry.failed) {
      this.renderer.transitionBackdrop(entry.img);
      this.loadedSceneLevel = lv;
      this.bgReady = true;
      this.bgFailed = false;
      this.syncLoadingBanner();
      return;
    }

    preloadPondSceneBackdrop(lv, { priority: 'high' }).then(({ ok, img, fallbackUsed }) => {
      if (!this.active || token !== this.sceneLoadToken) return;
      if (img) {
        this.renderer.transitionBackdrop(img);
        this.loadedSceneLevel = lv;
      }
      this.bgReady = Boolean(ok);
      this.bgFailed = !ok;
      this.syncLoadingBanner();
      if (fallbackUsed && announceFallback) {
        this.callbacks.onToast?.('该庭院景致加载失败，已自动回退青溪小池原图（容量不变）');
      }
    });
  }

  syncLoadingBanner() {
    if (!this.elLoading) return;
    const showLoading = !this.bgReady && !this.bgFailed;
    this.elLoading.classList.toggle('hidden', !showLoading);
    if (this.elEmptyHint) {
      const pond = this.sm.getPondState();
      this.elEmptyHint.classList.toggle('hidden', showLoading || pond.fishes.length > 0);
    }
  }

  close() {
    this.active = false;
    this.viewOnly = false;
    this.setFeedMode(false);
    this.closeModal();
    this.openToken += 1;
    this.sceneLoadToken += 1;
    this.stopLoop();
    this.elOverlay.classList.add('hidden', 'is-zen');
    this.elDrawer.classList.add('hidden');
    this.elFishCard.classList.add('hidden');
    this.elLoading?.classList.add('hidden');
    this.callbacks.onZenChange?.(false);
  }

  enterZenMode() {
    this.viewOnly = true;
    this.setFeedMode(false);
    this.closeModal();
    this.closeDrawer();
    this.closeFishCard();
    this.elOverlay.classList.add('is-zen');
    this.callbacks.onZenChange?.(true);
    this.callbacks.onToast?.('静观模式 · 轻点画面任意处恢复界面');
    requestAnimationFrame(() => this.fitFrame());
  }

  exitZenMode() {
    this.viewOnly = false;
    this.elOverlay.classList.remove('is-zen');
    this.callbacks.onZenChange?.(false);
    requestAnimationFrame(() => this.fitFrame());
  }

  fitFrame() {
    if (!this.elViewport || !this.elFrame) return;
    const meta = ART_ASSETS.scenes.pond.qingxi;
    const aspect = meta.naturalW / meta.naturalH;
    const availW = Math.max(120, this.elViewport.clientWidth);
    const availH = Math.max(180, this.elViewport.clientHeight);

    let fw = availW;
    let fh = fw / aspect;
    if (fh > availH) {
      fh = availH;
      fw = fh * aspect;
    }
    const w = Math.floor(fw);
    const h = Math.floor(fh);
    this.elFrame.style.width = `${w}px`;
    this.elFrame.style.height = `${h}px`;
    this.renderer.resize(w, h);
  }

  syncFromState() {
    const pond = this.sm.getPondState();
    const cap = this.sm.getPondCapacity();
    const sceneLevel = this.sm.getPondSceneLevel();
    const sceneTier = getPondTier(sceneLevel);

    this.sim.setSceneTier(sceneTier);
    this.sim.syncFishes(pond.fishes);

    if (this.active && this.loadedSceneLevel !== null && this.loadedSceneLevel !== sceneLevel) {
      this.loadSceneBackdrop(sceneLevel);
    }

    if (this.elTitleBadge) {
      this.elTitleBadge.textContent = sceneTier.name;
    }
    if (this.elCountBadge) {
      this.elCountBadge.textContent = `${pond.fishes.length}/${cap} 尾`;
    }
    const wth = this.callbacks.getWeather?.();
    if (this.elWeatherBadge && wth) {
      this.elWeatherBadge.innerHTML = `${weatherIcon(wth.id)}<span>${wth.name}</span>`;
    }
    if (this.elEmptyHint) {
      this.elEmptyHint.classList.toggle('hidden', (!this.bgReady && !this.bgFailed) || pond.fishes.length > 0);
    }

    if (this.selectedInstanceId) {
      const stillInPond = pond.fishes.some((f) => f.instanceId === this.selectedInstanceId);
      if (stillInPond) this.renderFishCard();
      else this.closeFishCard();
    }
    if (!this.elDrawer.classList.contains('hidden')) {
      this.renderDrawer();
    }
    if (this.modalMode === 'upgrade') {
      this.renderUpgradeModal();
    } else if (this.modalMode === 'scenes') {
      this.renderSceneSwitcherModal();
    }
  }

  startLoop() {
    if (this.rafId || document.hidden) return;
    this.lastTs = performance.now();
    const tick = (ts) => {
      if (!this.active) {
        this.rafId = null;
        return;
      }
      const dt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      perfProfile.sampleFrame(dt);

      const wth = this.callbacks.getWeather?.();
      this.sim.update(dt, wth?.id || 'sunny', { lowPower: perfProfile.lowPower });
      this.renderer.render({
        pondState: this.sm.getPondState(),
        weather: wth,
        selectedId: this.selectedInstanceId,
        bgReady: this.bgReady,
        bgFailed: this.bgFailed,
        sceneLevel: this.sm.getPondSceneLevel(),
      });

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  closeFishCard() {
    this.selectedInstanceId = null;
    this.sim.selectedInstanceId = null;
    this.editingRename = false;
    this.elFishCard?.classList.add('hidden');
  }

  renderFishCard() {
    const pond = this.sm.getPondState();
    const item = pond.fishes.find((f) => f.instanceId === this.selectedInstanceId);
    if (!item) {
      this.closeFishCard();
      return;
    }
    const sp = getFishById(item.fishId);
    const meta = RARITY_META[sp?.rarity || 'common'];
    const waterName = getWaterById(item.caughtWaterId || sp?.waterId || 'qingxi').name;
    const codexRec = this.sm.state.codex?.[item.fishId];
    const isVar = isSpecialVariant(item.variant);
    const varMeta = isVar ? getVariantMeta(item.variant) : null;
    const flipThumb = isFishThumbFacingLeft(item.fishId, item.variant);
    const thumb = sp ? getVariantFishThumbUrl(sp.id, item.variant) || getFishIllustrationUrl(sp, 92, 46) : '';
    const displayName = item.nickname ? `${item.nickname}` : sp?.name || '灵鱼';
    const subSpecies = item.nickname
      ? `本名：${isVar ? `${varMeta.name} · ` : ''}${sp?.name || '未知'}`
      : isVar
        ? varMeta.loreHint
        : sp?.lore?.slice(0, 26) || '';

    const renameRow = this.editingRename
      ? `
        <div class="pond-rename-row">
          <input type="text" id="inp-pond-rename" maxlength="10" placeholder="输入昵称（留空恢复原名）" value="${(item.nickname || '').replace(/"/g, '&quot;')}" />
          <button class="btn-mini gold" id="btn-pond-rename-save">保存</button>
          <button class="btn-mini" id="btn-pond-rename-cancel">取消</button>
        </div>
      `
      : `
        <div class="pond-card-actions">
          <button class="btn-mini inline-ico center" id="btn-pond-start-rename">${ICONS.pen}<span>改昵称</span></button>
          <button class="btn-mini inline-ico center" id="btn-pond-move-storage">${ICONS.chest}<span>移回背箱</span></button>
        </div>
      `;

    this.elFishCard.innerHTML = `
      <div class="pond-card-head">
        <div class="pond-card-left">
          ${thumb ? `<img class="fish-thumb ${flipThumb ? 'flip-x' : ''}" src="${thumb}" alt="${sp?.name || ''}" decoding="async" />` : ''}
          <div>
            <div class="pond-card-name">
              <span class="rarity-tag" style="color:${meta.color};background:${meta.badgeBg}">${meta.label}</span>
              ${isVar ? `<span class="variant-tag v-${item.variant}" style="color:${varMeta.color};background:${varMeta.badgeBg}">${varMeta.name}</span>` : ''}
              <strong>${displayName}</strong>
            </div>
            <div class="pond-card-sub">${subSpecies}</div>
          </div>
        </div>
        <button class="btn-mini" id="btn-pond-card-close">收起</button>
      </div>
      <div class="pond-card-meta">
        <span>斤两 <strong>${item.weight} 斤</strong> ${'★'.repeat(item.stars)}</span>
        <span>水域 <strong>${waterName}</strong></span>
        <span>捕获 <strong>${formatCatchDate(item.caughtAt)}</strong></span>
        ${codexRec ? `<span>鱼谱最高 <strong>${codexRec.maxWeight.toFixed(2)} 斤</strong></span>` : ''}
      </div>
      ${renameRow}
    `;
    this.elFishCard.classList.remove('hidden');

    document.getElementById('btn-pond-card-close')?.addEventListener('click', () => this.closeFishCard());

    document.getElementById('btn-pond-start-rename')?.addEventListener('click', () => {
      this.editingRename = true;
      this.renderFishCard();
      const inp = document.getElementById('inp-pond-rename');
      inp?.focus();
      inp?.select();
    });

    document.getElementById('btn-pond-rename-cancel')?.addEventListener('click', () => {
      this.editingRename = false;
      this.renderFishCard();
    });

    const saveRename = () => {
      const val = document.getElementById('inp-pond-rename')?.value ?? '';
      const res = this.sm.renamePondFish(item.instanceId, val);
      if (res.ok) {
        this.editingRename = false;
        this.audio.playJig();
        this.callbacks.onToast?.(res.nickname ? `已为爱鱼题名【${res.nickname}】` : '已恢复鱼种本名');
        this.syncFromState();
      } else {
        this.callbacks.onToast?.(res.msg);
      }
    };
    document.getElementById('btn-pond-rename-save')?.addEventListener('click', saveRename);
    document.getElementById('inp-pond-rename')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') saveRename();
    });

    document.getElementById('btn-pond-move-storage')?.addEventListener('click', () => {
      const res = this.sm.moveFishFromPond(item.instanceId, 'storage');
      if (res.ok) {
        this.audio.playJig();
        this.callbacks.onToast?.(`已将【${item.nickname || sp?.name || '灵鱼'}】移回小院存储箱`);
        this.closeFishCard();
        this.syncFromState();
      } else {
        this.callbacks.onToast?.(res.msg);
      }
    });
  }

  openDrawer() {
    this.elDrawer.classList.remove('hidden');
    this.renderDrawer();
  }

  closeDrawer() {
    this.elDrawer.classList.add('hidden');
  }

  openUpgradeModal() {
    this.modalMode = 'upgrade';
    this.elModal?.classList.remove('hidden');
    this.renderUpgradeModal();
  }

  openSceneSwitcherModal() {
    this.modalMode = 'scenes';
    this.elModal?.classList.remove('hidden');
    this.renderSceneSwitcherModal();
  }

  closeModal() {
    this.modalMode = null;
    this.upgradeBusy = false;
    this.elModal?.classList.add('hidden');
  }

  // ==================== 扩建预览与确认弹窗 ====================
  renderUpgradeModal() {
    if (!this.elModalBody || !this.elModalTitle) return;
    const check = this.sm.checkPondUpgradeStatus();
    if (!check.nextTier) {
      this.openSceneSwitcherModal();
      return;
    }

    const curTier = check.curTier;
    const nextTier = check.nextTier;
    const previewUrl = getPondSceneBackdropUrl(nextTier.level);
    this.elModalTitle.innerHTML = `${ICONS.lotus}<span>庭院扩建 · 预览【${nextTier.name}】</span>`;

    let statsHtml = '';
    let confirmBtnHtml = '';

    if (nextTier.requiresLampUnlocked) {
      const remainSp = Math.max(0, 3 - check.distinctInPond);
      statsHtml = `
        <div class="pond-upgrade-stats">
          <div class="pond-stat-line">
            <span>容量变化</span>
            <strong class="is-ok">${curTier.capacity} 尾 → ${nextTier.capacity} 尾（永久）</strong>
          </div>
          <div class="pond-stat-line">
            <span>解锁条件</span>
            <strong class="${remainSp > 0 ? 'is-short' : 'is-ok'}">三种不同鱼同池点亮古灯（${check.distinctInPond}/3 种）</strong>
          </div>
          <div class="pond-stat-line">
            <span>扩建费用</span>
            <strong class="is-ok">免费（0 文）</strong>
          </div>
        </div>
        <div class="shop-item-desc">将第 3 种不同鱼类放入鱼池（同种异变不重复计种），点亮苔石古灯时即在同一笔存档内免费永久扩至 6 尾并开启【${nextTier.name}】。</div>
      `;
      confirmBtnHtml = `<button class="qx-btn-jade full" id="btn-pond-upgrade-goto-pick">去挑选鱼入池</button>`;
    } else {
      const goldAfter = check.goldHave - check.cost;
      statsHtml = `
        <div class="pond-upgrade-stats">
          <div class="pond-stat-line">
            <span>容量变化</span>
            <strong class="is-ok">${curTier.capacity} 尾 → ${nextTier.capacity} 尾（永久）</strong>
          </div>
          <div class="pond-stat-line">
            <span>鱼谱物种</span>
            <strong class="${check.speciesShort > 0 ? 'is-short' : 'is-ok'}">
              ${check.speciesHave} / ${check.speciesNeed} 种${check.speciesShort > 0 ? `（尚缺 ${check.speciesShort} 种）` : ' · 已达成'}
            </strong>
          </div>
          <div class="pond-stat-line">
            <span>扩建费用</span>
            <strong>${check.cost} 文</strong>
          </div>
          <div class="pond-stat-line">
            <span>当前余额</span>
            <strong class="${check.goldShort > 0 ? 'is-short' : ''}">
              ${check.goldHave} 文${check.goldShort > 0 ? `（尚缺 ${check.goldShort} 文）` : ''}
            </strong>
          </div>
          <div class="pond-stat-line">
            <span>扩建后余额</span>
            <strong class="${goldAfter < 0 ? 'is-short' : 'is-ok'}">${goldAfter >= 0 ? `${goldAfter} 文` : '余额不足'}</strong>
          </div>
        </div>
        <div class="shop-item-desc">扩建后默认展示【${nextTier.name}】新景，之后可随时免费切回任意已解锁旧景，容量永久保持不变。</div>
      `;
      confirmBtnHtml = `
        <button class="${check.canUpgrade ? 'qx-btn-jade' : 'qx-btn-outline is-short'} full" id="btn-pond-upgrade-confirm" data-expected-level="${nextTier.level}" ${
          !check.canUpgrade || this.upgradeBusy ? 'disabled' : ''
        }>
          ${check.canUpgrade ? `确认扩建（${check.cost} 文）` : '条件尚未齐备'}
        </button>
      `;
    }

    this.elModalBody.innerHTML = `
      <div class="pond-preview-banner">
        <img src="${previewUrl}" alt="${nextTier.name}预览" decoding="async" onerror="this.style.display='none'" />
        <div class="pond-preview-caption">
          <strong>${nextTier.name}</strong>
          <span>Lv.${nextTier.level} · 容鱼 ${nextTier.capacity} 尾</span>
        </div>
      </div>
      <div class="shop-item-desc">${nextTier.desc}</div>
      ${statsHtml}
      <div class="pond-modal-actions">
        <button class="qx-btn-outline full" id="btn-pond-upgrade-cancel">取消</button>
        ${confirmBtnHtml}
      </div>
    `;

    document.getElementById('btn-pond-upgrade-cancel')?.addEventListener('click', () => {
      this.audio.playJig();
      this.closeModal();
    });

    document.getElementById('btn-pond-upgrade-goto-pick')?.addEventListener('click', () => {
      this.audio.playJig();
      this.closeModal();
    });

    document.getElementById('btn-pond-upgrade-confirm')?.addEventListener('click', (e) => {
      if (this.upgradeBusy) return;
      const btn = e.currentTarget;
      const expectedLv = Number(btn.dataset.expectedLevel);
      this.upgradeBusy = true;
      btn.disabled = true;

      const res = this.sm.upgradePond(expectedLv);
      this.upgradeBusy = false;
      if (res.ok) {
        this.audio.playCatchFanfare(true);
        this.callbacks.onToast?.(res.msg);
        this.closeModal();
        this.loadSceneBackdrop(res.tier.level);
        this.syncFromState();
      } else {
        this.callbacks.onToast?.(res.msg);
        this.renderUpgradeModal();
      }
    });
  }

  // ==================== 自由换景弹窗（免费切换已解锁外观，不降容） ====================
  renderSceneSwitcherModal() {
    if (!this.elModalBody || !this.elModalTitle) return;
    const pond = this.sm.getPondState();
    const curLevel = pond.level;
    const activeScene = this.sm.getPondSceneLevel();
    const cap = this.sm.getPondCapacity();

    this.elModalTitle.innerHTML = `${ICONS.lotus}<span>庭院换景（容量恒为 ${cap} 尾）</span>`;

    const cards = POND_TIERS.map((t) => {
      const unlocked = t.level <= curLevel;
      const isCur = t.level === activeScene;
      const thumbUrl = getPondSceneBackdropUrl(t.level);
      const unlockTip = t.requiresLampUnlocked
        ? '三鱼同池点亮古灯免费解锁'
        : t.level === 0
          ? '初始庭院'
          : `需鱼谱 ${t.species} 种 · ${t.cost} 文扩建`;
      return `
        <div class="pond-scene-card ${isCur ? 'is-current' : ''} ${unlocked ? '' : 'is-locked'}">
          <img class="pond-scene-thumb" src="${thumbUrl}" alt="${t.name}" loading="lazy" decoding="async" onerror="this.style.opacity='0.2'" />
          <div style="flex:1;min-width:0;">
            <div class="shop-item-name">${t.name} <span class="qx-meta-muted">Lv.${t.level}</span></div>
            <div class="shop-item-desc">${unlocked ? t.desc : unlockTip}</div>
          </div>
          ${
            isCur
              ? `<span class="qx-jade-tag">当前景致</span>`
              : unlocked
                ? `<button class="btn-mini gold" data-switch-scene="${t.level}">换景</button>`
                : `<span class="qx-meta-muted">未解锁</span>`
          }
        </div>
      `;
    }).join('');

    this.elModalBody.innerHTML = `
      <div class="shop-item-desc" style="margin-bottom:8px;">
        可免费切回任意已解锁的庭院旧景；无论选用哪一景致，容鱼上限始终保持 <strong>${cap} 尾</strong>，不改变游戏天气与鱼情。
      </div>
      <div class="pond-scene-list">${cards}</div>
    `;

    this.elModalBody.querySelectorAll('[data-switch-scene]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetLv = Number(btn.dataset.switchScene);
        const res = this.sm.setPondSceneLevel(targetLv);
        if (res.ok) {
          this.audio.playJig();
          if (res.msg) this.callbacks.onToast?.(res.msg);
          this.loadSceneBackdrop(res.sceneLevel);
          this.syncFromState();
        } else {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });
  }

  // ==================== 放养管理抽屉 ====================
  renderDrawer() {
    const s = this.sm.state;
    const pond = this.sm.getPondState();
    const tier = this.sm.getPondTierInfo();
    const sceneTier = this.sm.getPondSceneTierInfo();
    const check = this.sm.checkPondUpgradeStatus();
    const nextTier = check.nextTier;
    const cap = tier.capacity;
    const isFull = pond.fishes.length >= cap;
    const isOverCap = pond.fishes.length > cap;
    const distinctSpecies = new Set(pond.fishes.map((f) => f.fishId)).size;

    // 顶部成长与下级预览文案（条件未齐也能预览并标明尚缺物种数和铜钱）
    let nextPreviewHtml = '';
    let topButtonsHtml = '';
    if (nextTier) {
      if (nextTier.requiresLampUnlocked) {
        const needMore = Math.max(0, 3 - distinctSpecies);
        nextPreviewHtml = `
          <div class="shop-item-desc" style="margin-top:4px;color:#24665A;">
            下级【${nextTier.name}】容鱼 ${nextTier.capacity} 尾 · 点亮古灯免费扩建（还需 ${needMore} 种不同鱼同池）
          </div>
        `;
      } else {
        const missingParts = [];
        if (check.speciesShort > 0) missingParts.push(`尚缺 ${check.speciesShort} 种鱼谱`);
        if (check.goldShort > 0) missingParts.push(`尚缺 ${check.goldShort} 文`);
        const statusStr = missingParts.length > 0 ? missingParts.join(' · ') : '条件已齐，可立即扩建';
        nextPreviewHtml = `
          <div class="shop-item-desc" style="margin-top:4px;color:${missingParts.length > 0 ? '#A63726' : '#24665A'};">
            下级【${nextTier.name}】容鱼 ${nextTier.capacity} 尾 · 需 ${nextTier.species} 种 / ${nextTier.cost} 文（${statusStr}）
          </div>
        `;
      }
      topButtonsHtml = `
        <div class="pond-tier-top-actions">
          <button class="btn-mini ${check.canUpgrade ? 'gold' : ''}" id="btn-pond-open-upgrade">扩建</button>
          ${pond.level >= 1 ? `<button class="btn-mini" id="btn-pond-open-scenes">换景</button>` : ''}
        </div>
      `;
    } else {
      nextPreviewHtml = `
        <div class="shop-item-desc" style="margin-top:4px;color:#24665A;">
          已达满级大境 · 可随时免费切换全部 5 处已解锁庭院景致
        </div>
      `;
      topButtonsHtml = `
        <div class="pond-tier-top-actions">
          <button class="btn-mini gold" id="btn-pond-open-scenes">换景</button>
        </div>
      `;
    }

    const sceneDiffNote =
      sceneTier.level !== tier.level ? ` · 当前景致【${sceneTier.name}】` : '';

    const decorChips = POND_DECORATIONS.map((dec) => {
      const unlocked = Boolean(pond.unlockedDecors?.[dec.id]);
      const active = unlocked && pond.activeDecors?.[dec.id] !== false;
      const hint =
        dec.id === 'pond_lamp' && !unlocked ? `三种不同鱼同池解锁并免费扩至 6 尾（当前 ${distinctSpecies}/3）` : dec.unlockRule;
      return `
        <div class="pond-decor-row ${unlocked ? '' : 'locked'}">
          <div>
            <div class="shop-item-name">${dec.name} ${unlocked ? '<span class="qx-jade-tag">已解锁</span>' : '<span class="qx-meta-muted">未解锁</span>'}</div>
            <div class="shop-item-desc">${unlocked ? dec.desc : hint}</div>
          </div>
          ${
            unlocked
              ? `<button class="btn-mini ${active ? 'gold' : ''}" data-toggle-decor="${dec.id}">${active ? '展示中' : '已收起'}</button>`
              : `<span class="qx-meta-muted">待启</span>`
          }
        </div>
      `;
    }).join('');

    const pondListHtml =
      pond.fishes.length === 0
        ? `<div class="empty-tip">池中尚无游鱼，可从下方鱼护或小院存储箱挑选爱鱼入池（首次入池将绽放荷花）。</div>`
        : pond.fishes
            .map((item) => {
              const sp = getFishById(item.fishId);
              const meta = RARITY_META[sp?.rarity || 'common'];
              const isVar = isSpecialVariant(item.variant);
              const varMeta = isVar ? getVariantMeta(item.variant) : null;
              const flipThumb = isFishThumbFacingLeft(item.fishId, item.variant);
              const thumb = sp ? getVariantFishThumbUrl(sp.id, item.variant) || getFishIllustrationUrl(sp, 92, 46) : '';
              return `
                <div class="fish-row">
                  <div class="fish-row-left">
                    ${thumb ? `<img class="fish-thumb ${flipThumb ? 'flip-x' : ''}" src="${thumb}" alt="${sp?.name || ''}" decoding="async" />` : ''}
                    <div>
                      <div class="fish-row-name">
                        <span class="rarity-tag" style="color:${meta.color};background:${meta.badgeBg}">${meta.label}</span>
                        ${isVar ? `<span class="variant-tag v-${item.variant}" style="color:${varMeta.color};background:${varMeta.badgeBg}">${varMeta.name}</span>` : ''}
                        ${item.nickname ? `${item.nickname} <span class="sub-tag">(${sp?.name || ''})</span>` : sp?.name || '灵鱼'}
                      </div>
                      <div class="fish-row-sub">${item.weight} 斤 · ${'★'.repeat(item.stars)} · 池中受保护</div>
                    </div>
                  </div>
                  <div class="fish-row-btns">
                    <button class="btn-mini" data-focus-pond="${item.instanceId}">点看</button>
                    <button class="btn-mini" data-pond-to-storage="${item.instanceId}">移回背箱</button>
                  </div>
                </div>
              `;
            })
            .join('');

    const candidates = [
      ...s.backpack.map((c) => ({ item: c, source: 'backpack', sourceLabel: '鱼护' })),
      ...s.storage.map((c) => ({ item: c, source: 'storage', sourceLabel: '背箱' })),
    ];

    const candHtml =
      candidates.length === 0
        ? `<div class="empty-tip">鱼护与存储箱暂无可入池鱼获，出海垂钓后再来放养吧。</div>`
        : candidates
            .map(({ item, source, sourceLabel }) => {
              const sp = getFishById(item.fishId);
              const meta = RARITY_META[sp?.rarity || 'common'];
              const isVar = isSpecialVariant(item.variant);
              const varMeta = isVar ? getVariantMeta(item.variant) : null;
              const flipThumb = isFishThumbFacingLeft(item.fishId, item.variant);
              const thumb = sp ? getVariantFishThumbUrl(sp.id, item.variant) || getFishIllustrationUrl(sp, 92, 46) : '';
              return `
                <div class="fish-row">
                  <div class="fish-row-left">
                    ${thumb ? `<img class="fish-thumb ${flipThumb ? 'flip-x' : ''}" src="${thumb}" alt="${sp?.name || ''}" decoding="async" />` : ''}
                    <div>
                      <div class="fish-row-name">
                        <span class="rarity-tag" style="color:${meta.color};background:${meta.badgeBg}">${meta.label}</span>
                        ${isVar ? `<span class="variant-tag v-${item.variant}" style="color:${varMeta.color};background:${varMeta.badgeBg}">${varMeta.name}</span>` : ''}
                        ${sp?.name || '灵鱼'} <span class="sub-tag">· ${sourceLabel}</span>
                      </div>
                      <div class="fish-row-sub">${item.weight} 斤 · ${'★'.repeat(item.stars)} · 估价 ${item.price} 文</div>
                    </div>
                  </div>
                  <div class="fish-row-btns">
                    <button class="btn-mini gold" data-put-pond="${item.instanceId}" data-put-src="${source}" ${isFull ? 'disabled' : ''}>${isFull ? '已满' : '入池'}</button>
                  </div>
                </div>
              `;
            })
            .join('');

    this.elDrawerBody.innerHTML = `
      <div class="pond-tier-card">
        <div style="flex:1;min-width:0;">
          <div class="shop-item-name">${tier.name}（${pond.fishes.length}/${cap} 尾） <span class="qx-meta-muted">Lv.${tier.level}/4${sceneDiffNote}</span></div>
          <div class="shop-item-desc">${
            isOverCap
              ? '当前池中鱼数超过容量，已为您完整保留现有游鱼，但暂不可继续入池。'
              : tier.desc
          }</div>
          ${nextPreviewHtml}
        </div>
        ${topButtonsHtml}
      </div>

      <div class="shop-section-title">池中游鱼</div>
      <div class="fish-list">${pondListHtml}</div>

      <div class="shop-section-title" style="margin-top:12px;">从鱼护 / 背箱移入鱼池</div>
      <div class="fish-list">${candHtml}</div>

      <div class="shop-section-title" style="margin-top:12px;">庭院景致</div>
      <div class="fish-list">${decorChips}</div>
    `;

    document.getElementById('btn-pond-open-upgrade')?.addEventListener('click', () => {
      this.audio.playJig();
      this.openUpgradeModal();
    });

    document.getElementById('btn-pond-open-scenes')?.addEventListener('click', () => {
      this.audio.playJig();
      this.openSceneSwitcherModal();
    });

    this.elDrawerBody.querySelectorAll('[data-focus-pond]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedInstanceId = btn.dataset.focusPond;
        this.sim.selectedInstanceId = this.selectedInstanceId;
        this.closeDrawer();
        this.renderFishCard();
      });
    });

    this.elDrawerBody.querySelectorAll('[data-pond-to-storage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.moveFishFromPond(btn.dataset.pondToStorage, 'storage');
        if (res.ok) {
          this.audio.playJig();
          this.callbacks.onToast?.('已移回小院存储箱');
          this.syncFromState();
        } else {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });

    this.elDrawerBody.querySelectorAll('[data-put-pond]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.moveFishToPond(btn.dataset.putPond, btn.dataset.putSrc);
        if (res.ok) {
          this.handlePutSuccess(res);
          this.syncFromState();
        } else {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });

    this.elDrawerBody.querySelectorAll('[data-toggle-decor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.togglePondDecor(btn.dataset.toggleDecor);
        if (res.ok) {
          this.audio.playJig();
          this.renderDrawer();
        } else {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });
  }

  handlePutSuccess(res) {
    const sp = getFishById(res.item.fishId);
    if (res.autoExpandedToLv1) {
      this.audio.playCatchFanfare(true);
      this.callbacks.onToast?.(LAMP_EXPAND_NOTICE);
      if (this.active) {
        this.loadSceneBackdrop(res.sceneLevel ?? 1);
      }
      return;
    }

    const unlockMsgs = [];
    if (res.newlyUnlockedDecors?.includes('pond_lotus')) {
      unlockMsgs.push('庭院荷花初绽');
    }
    if (res.newlyUnlockedDecors?.includes('pond_lamp')) {
      unlockMsgs.push('三鱼同池 · 苔石古灯点亮');
    }
    if (unlockMsgs.length > 0) {
      this.audio.playCatchFanfare(true);
      this.callbacks.onToast?.(`【${sp?.name || '灵鱼'}】入池！解锁景致：${unlockMsgs.join('、')}`);
    } else {
      this.audio.playTreasure();
      this.callbacks.onToast?.(`已将【${sp?.name || '灵鱼'}】放养入青溪别院（${res.pondCount}/${res.pondCapacity}）`);
    }
  }
}
