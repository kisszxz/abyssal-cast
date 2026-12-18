// 包 C1「青溪别院」交互控制器
// 完整承接：活水鱼池观赏、点鱼查看与自定义昵称、放养管理（鱼护/背箱 <-> 鱼池）、装饰解锁与开关、隐藏全部 UI 的静观模式。

import { ART_ASSETS } from '../config/artAssets.js';
import { POND_DECORATIONS } from '../config/pond.js';
import { isSpecialVariant, getVariantMeta } from '../config/variants.js';
import { getFishById, RARITY_META } from '../config/fish.js';
import { getWaterById } from '../config/waters.js';
import { perfProfile } from '../engine/perf.js';
import { PondSimulation } from '../engine/pondSim.js';
import { PondRenderer } from '../render/pondRenderer.js';
import {
  preloadPondAssets,
  getPondBackdropEntry,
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

export class PondUIController {
  constructor(stateManager, audio, callbacks) {
    this.sm = stateManager;
    this.audio = audio;
    this.callbacks = callbacks || {};

    this.elOverlay = document.getElementById('pond-overlay');
    this.elViewport = document.getElementById('pond-viewport');
    this.elFrame = document.getElementById('pond-frame');
    this.elCanvas = document.getElementById('pond-canvas');
    this.elCountBadge = document.getElementById('pond-count-badge');
    this.elWeatherBadge = document.getElementById('pond-weather-badge');
    this.elEmptyHint = document.getElementById('pond-empty-hint');
    this.elLoading = document.getElementById('pond-loading');
    this.elFishCard = document.getElementById('pond-fish-card');
    this.elDrawer = document.getElementById('pond-drawer');
    this.elDrawerBody = document.getElementById('pond-drawer-body');

    this.sim = new PondSimulation(ART_ASSETS.scenes.pond.qingxi.fallbackConfig);
    this.renderer = new PondRenderer(this.elCanvas, this.sim);

    this.active = false;
    this.viewOnly = false; // 静观模式（隐藏全部 UI）
    this.bgReady = false;
    this.bgFailed = false;
    this.openToken = 0;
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
      this.openDrawer();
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

    // 画布点击：静观模式首击只恢复界面 / 点鱼优先打开信息 / 点空白水域保留涟漪并轻撒少量鱼食
    this.elCanvas?.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.audio.unlock();

      if (this.viewOnly) {
        this.exitZenMode();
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
        this.sim.spawnRipple(hit.x, hit.y, 0.07);
        this.audio.playJig();
        this.renderFishCard();
      } else {
        this.closeFishCard();
        const fed = this.sim.dropFood(nx, ny, { lowPower: perfProfile.lowPower });
        this.audio.tone(fed ? 520 : 440, 0.08, 'sine', 0.055, 0);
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
        else if (!this.elDrawer.classList.contains('hidden')) this.closeDrawer();
        else if (this.selectedInstanceId) this.closeFishCard();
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

  open() {
    this.active = true;
    this.viewOnly = false;
    this.editingRename = false;
    this.selectedInstanceId = null;
    this.sim.selectedInstanceId = null;
    const token = ++this.openToken;

    this.elOverlay.classList.remove('hidden', 'is-zen');
    this.elDrawer.classList.add('hidden');
    this.elFishCard.classList.add('hidden');

    const wth = this.callbacks.getWeather?.();
    this.audio.setWeatherAmbience?.(wth?.id || 'sunny');
    this.audio.setSceneMode?.('water');

    // 检查底图是否已 decode 就绪，未就绪前先展示雅致过渡遮罩，绝不先露出悬空灯光与水草！
    const bgEntry = getPondBackdropEntry();
    this.bgReady = Boolean(bgEntry.ready && bgEntry.img && !bgEntry.failed);
    this.bgFailed = Boolean(bgEntry.failed);
    this.syncLoadingBanner();

    this.syncFromState();
    this.fitFrame();
    this.startLoop();

    preloadPondAssets({ priority: 'high' }).then(({ bgOk, config }) => {
      // 防快速进出竞态：若已退出或开启了新一次进入，丢弃过期回调
      if (!this.active || token !== this.openToken) return;
      this.bgReady = Boolean(bgOk);
      this.bgFailed = !bgOk;
      if (config) {
        this.sim.setConfig(config);
        this.sim.syncFishes(this.sm.getPondState().fishes);
      }
      this.syncLoadingBanner();
      if (!bgOk) {
        this.callbacks.onToast?.('庭院底图加载失败，仍可使用放养管理与小院背箱');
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
    this.openToken += 1;
    this.stopLoop();
    this.elOverlay.classList.add('hidden', 'is-zen');
    this.elDrawer.classList.add('hidden');
    this.elFishCard.classList.add('hidden');
    this.elLoading?.classList.add('hidden');
    this.callbacks.onZenChange?.(false);
  }

  enterZenMode() {
    this.viewOnly = true;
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
    this.sim.syncFishes(pond.fishes);

    if (this.elCountBadge) {
      this.elCountBadge.textContent = `${pond.fishes.length}/${cap} 尾`;
    }
    const wth = this.callbacks.getWeather?.();
    if (this.elWeatherBadge && wth) {
      this.elWeatherBadge.innerHTML = `${weatherIcon(wth.id)}<span>${wth.name}</span>`;
    }
    if (this.elEmptyHint) {
      this.elEmptyHint.classList.toggle('hidden', pond.fishes.length > 0);
    }

    if (this.selectedInstanceId) {
      const stillInPond = pond.fishes.some((f) => f.instanceId === this.selectedInstanceId);
      if (stillInPond) this.renderFishCard();
      else this.closeFishCard();
    }
    if (!this.elDrawer.classList.contains('hidden')) {
      this.renderDrawer();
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
      this.sim.update(dt, wth?.id || 'sunny');
      this.renderer.render({
        pondState: this.sm.getPondState(),
        weather: wth,
        selectedId: this.selectedInstanceId,
        bgReady: this.bgReady,
        bgFailed: this.bgFailed,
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
          <button class="btn-gold small" id="btn-pond-rename-save">保存</button>
          <button class="btn-mini" id="btn-pond-rename-cancel">取消</button>
        </div>
      `
      : `
        <div class="pond-card-actions">
          <button class="btn-soft inline-ico" id="btn-pond-start-rename">${ICONS.pen}<span>改昵称</span></button>
          <button class="btn-soft inline-ico" id="btn-pond-move-storage">${ICONS.chest}<span>移回背箱</span></button>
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

  renderDrawer() {
    const s = this.sm.state;
    const pond = this.sm.getPondState();
    const tier = this.sm.getPondTierInfo();
    const cap = tier.capacity;
    const isFull = pond.fishes.length >= cap;
    const distinctSpecies = new Set(pond.fishes.map((f) => f.fishId)).size;

    const decorChips = POND_DECORATIONS.map((dec) => {
      const unlocked = Boolean(pond.unlockedDecors?.[dec.id]);
      const active = unlocked && pond.activeDecors?.[dec.id] !== false;
      const hint =
        dec.id === 'pond_lamp' && !unlocked ? `三种不同鱼同池解锁（当前 ${distinctSpecies}/3）` : dec.unlockRule;
      return `
        <div class="pond-decor-row ${unlocked ? '' : 'locked'}">
          <div>
            <div class="shop-item-name">${dec.name} ${unlocked ? '<span class="owned-tag">已解锁</span>' : '<span class="sub-tag">未解锁</span>'}</div>
            <div class="shop-item-desc">${unlocked ? dec.desc : hint}</div>
          </div>
          ${
            unlocked
              ? `<button class="btn-mini ${active ? 'gold' : ''}" data-toggle-decor="${dec.id}">${active ? '展示中' : '已收起'}</button>`
              : `<span class="quest-done-tag">待启</span>`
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

    const nextTier = this.sm.getNextPondTierInfo();
    const curGold = this.sm.state.gold;
    let tierActionHtml = `<span class="qx-max-stamp">满阶 Lv.${tier.level}</span>`;
    let nextDescHtml = '';
    if (nextTier) {
      const canAfford = curGold >= nextTier.upgradePrice;
      const shortage = nextTier.upgradePrice - curGold;
      nextDescHtml = `<div class="shop-item-desc" style="margin-top:4px;color:#24665A;">下阶【${nextTier.name}】：容鱼 ${cap} → ${nextTier.capacity} 尾（当前 ${curGold} 文）</div>`;
      tierActionHtml = `
        <button class="${canAfford ? 'qx-btn-jade' : 'qx-btn-outline is-short'}" id="btn-pond-upgrade" style="min-height:40px;min-width:84px;padding:4px 10px;font-size:13px;">
          <span>拓建 ${nextTier.upgradePrice} 文</span>
          ${!canAfford ? `<small>尚缺 ${shortage} 文</small>` : ''}
        </button>
      `;
    }

    this.elDrawerBody.innerHTML = `
      <div class="pond-tier-card">
        <div style="flex:1;min-width:0;">
          <div class="shop-item-name">${tier.name}（${pond.fishes.length}/${cap} 尾） <span class="qx-meta-muted">Lv.${tier.level}/3</span></div>
          <div class="shop-item-desc">${tier.desc}${isFull ? ' 池位已满，可拓建鱼池或移回一尾至背箱。' : ''}</div>
          ${nextDescHtml}
        </div>
        ${tierActionHtml}
      </div>

      <div class="shop-section-title">池中游鱼</div>
      <div class="fish-list">${pondListHtml}</div>

      <div class="shop-section-title" style="margin-top:12px;">从鱼护 / 背箱移入鱼池</div>
      <div class="fish-list">${candHtml}</div>

      <div class="shop-section-title" style="margin-top:12px;">庭院景致</div>
      <div class="fish-list">${decorChips}</div>
    `;

    document.getElementById('btn-pond-upgrade')?.addEventListener('click', () => {
      const res = this.sm.upgradePond();
      if (res.ok) {
        this.audio.playCatchFanfare(true);
        this.callbacks.onToast?.(res.msg);
        this.syncFromState();
      } else {
        this.callbacks.onToast?.(res.msg);
      }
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
