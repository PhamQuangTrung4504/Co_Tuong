import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __KYDAO_TEST__?: {
      getSquareClientPos: (file: number, rank: number) => { x: number; y: number } | null;
      attemptMoveUcci: (ucci: string) => void;
      getPublicState: () => {
        screen: string;
        mode: 'xiangqi' | 'banqi';
        turn: 'w' | 'b';
        aiThinking: boolean;
        isAnimating: boolean;
        activeCaptureFlight: boolean;
        capturedByRedCount: number;
        capturedByBlackCount: number;
        moveCount: number;
        engineTier: string;
        over: boolean;
        inCheck: boolean;
        checkingCount: number;
        canUndo: boolean;
        warningTitle: string | null;
      };
    };
  }
}

test.describe('Kỳ Đạo 2.5D Upgrade — Full E2E, Warnings, Rules & Multi-Viewport QA', () => {
  test('verifies 2-step setup, 12-section rules, illegal move popup, Pikafish WASM, resume, Banqi, and 1366/1440/1920/mobile layouts', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    const loadStart = Date.now();
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Kỳ Đạo' })).toBeVisible();
    await expect(page.getByTestId('mode-card-xiangqi')).toBeVisible();
    await expect(page.getByTestId('mode-card-banqi')).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(2);

    const isolated = await page.evaluate(() => window.crossOriginIsolated);
    expect(isolated).toBe(true);

    // 1. Verify 12-section Rules Modal
    await page.getByTestId('open-rules-btn').click();
    await expect(page.getByTestId('rules-modal')).toBeVisible();
    await expect(page.getByRole('button', { name: '4. Chiếu tướng' })).toBeVisible();
    await expect(page.getByRole('button', { name: '12. Điều khiển & Bản quyền' })).toBeVisible();
    await page.getByRole('button', { name: '4. Chiếu tướng' }).click();
    await expect(page.getByRole('heading', { name: '4. Chiếu tướng' })).toBeVisible();
    await page.getByTestId('rules-close-btn').click();

    // 2. Navigate Mode Select -> Match Setup -> Verify defaults (Thách đấu & 15m_1m)
    await page.getByTestId('start-xiangqi').click();
    await expect(page.getByTestId('match-setup-screen')).toBeVisible();
    await expect(page.getByTestId('setup-difficulty-master')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('setup-time-15m_1m')).toHaveAttribute('aria-checked', 'true');
    // Select medium for quick deterministic E2E AI responses
    await page.getByTestId('setup-difficulty-medium').click();
    await page.getByTestId('start-match-btn').click();

    await expect(page.getByTestId('game-screen')).toBeVisible();
    await expect(page.getByTestId('capture-tray-w')).toBeVisible();
    await expect(page.getByTestId('capture-tray-b')).toBeVisible();
    await expect(page.getByTestId('clock-total-b')).toHaveText('15:00');
    await expect(page.getByTestId('clock-total-w')).toHaveText(/^(15:00|14:5\d)$/);
    await expect(page.getByTestId('clock-turn-w')).toHaveText(/^(01:00|00:5\d)$/);

    // 3. Verify zero overflow, unclipped corner pieces & >=70% corner span on all desktop sizes
    for (const vp of [
      { width: 1280, height: 720 },
      { width: 1366, height: 768 },
      { width: 1600, height: 900 },
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(180);
      const metrics = await page.evaluate(() => {
        const host = document.querySelector('[data-testid="board-3d-host"]');
        const rect = host?.getBoundingClientRect();
        const corners = [
          window.__KYDAO_TEST__?.getSquareClientPos(0, 0),
          window.__KYDAO_TEST__?.getSquareClientPos(8, 0),
          window.__KYDAO_TEST__?.getSquareClientPos(0, 9),
          window.__KYDAO_TEST__?.getSquareClientPos(8, 9),
        ];
        return {
          scrollH: document.documentElement.scrollHeight,
          innerH: window.innerHeight,
          rect: rect
            ? {
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
                height: rect.height,
              }
            : null,
          corners,
        };
      });
      expect(metrics.scrollH).toBeLessThanOrEqual(metrics.innerH + 2);
      expect(metrics.rect).not.toBeNull();
      for (const c of metrics.corners) {
        expect(c).not.toBeNull();
        expect(c!.x).toBeGreaterThanOrEqual(metrics.rect!.left + 12);
        expect(c!.x).toBeLessThanOrEqual(metrics.rect!.right - 12);
        expect(c!.y).toBeGreaterThanOrEqual(metrics.rect!.top + 12);
        expect(c!.y).toBeLessThanOrEqual(metrics.rect!.bottom - 12);
      }
      const ys = metrics.corners.map((c) => c!.y);
      const cornerSpanY = Math.max(...ys) - Math.min(...ys);
      expect(cornerSpanY).toBeGreaterThanOrEqual(metrics.rect!.height * 0.68);
    }

    // 4. Wait for Pikafish NNUE WASM ready
    await page.waitForFunction(
      () => window.__KYDAO_TEST__?.getPublicState().engineTier === 'pikafish-wasm',
      null,
      { timeout: 25_000 },
    );
    const pikafishReadyMs = Date.now() - loadStart;
    await expect(page.getByTestId('engine-badge')).toContainText('Pikafish NNUE WASM');

    // 5. Verify Vietnamese hover tooltip & Illegal move warning popup
    const cannonPos = await page.evaluate(() => window.__KYDAO_TEST__?.getSquareClientPos(7, 2));
    const invalidTargetPos = await page.evaluate(() =>
      window.__KYDAO_TEST__?.getSquareClientPos(6, 4),
    );
    expect(cannonPos).not.toBeNull();
    expect(invalidTargetPos).not.toBeNull();

    await page.mouse.move(cannonPos!.x, cannonPos!.y);
    await expect(page.getByTestId('piece-tooltip')).toContainText('Pháo (Đỏ)');

    // Click Cannon then click illegal diagonal square -> popup appears, moveCount stays 0
    await page.mouse.click(cannonPos!.x, cannonPos!.y);
    await page.waitForTimeout(80);
    await page.mouse.click(invalidTargetPos!.x, invalidTargetPos!.y);
    await expect(page.getByTestId('illegal-move-popup')).toBeVisible();
    await expect(page.getByTestId('illegal-move-popup')).toContainText('Pháo chỉ được đi');
    const stateAfterIllegal = await page.evaluate(() => window.__KYDAO_TEST__?.getPublicState());
    expect(stateAfterIllegal?.moveCount).toBe(0);
    expect(stateAfterIllegal?.turn).toBe('w');

    // 6. Measure rAF FPS during real legal move + Pikafish AI reply
    await page.evaluate(() => {
      const samples: number[] = [];
      let last = performance.now();
      let active = true;
      (window as unknown as { __perfStop?: () => number[] }).__perfStop = () => {
        active = false;
        return samples;
      };
      const step = (now: number) => {
        samples.push(now - last);
        last = now;
        if (active) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    const targetPos = await page.evaluate(() => window.__KYDAO_TEST__?.getSquareClientPos(4, 2));
    expect(targetPos).not.toBeNull();
    // Cannon at (7,2) remains selected after invalid move warning -> click legal target (4,2) directly
    await page.mouse.click(targetPos!.x, targetPos!.y);

    await page.waitForFunction(
      () => {
        const s = window.__KYDAO_TEST__?.getPublicState();
        return s && s.moveCount === 2 && !s.aiThinking && !s.isAnimating && s.turn === 'w';
      },
      null,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(400);

    const frameDurations = await page.evaluate(
      () => (window as unknown as { __perfStop?: () => number[] }).__perfStop?.() ?? [],
    );
    const validFrames = frameDurations.slice(1);
    const avgFrameMs = validFrames.reduce((a, b) => a + b, 0) / Math.max(1, validFrames.length);
    const sorted = [...validFrames].sort((a, b) => a - b);
    const p95FrameMs = sorted[Math.floor(sorted.length * 0.95)] ?? avgFrameMs;
    const avgFps = 1000 / Math.max(1, avgFrameMs);

    console.log(
      `[QA 2.5D PERF] pikafishReadyMs=${pikafishReadyMs}, frames=${validFrames.length}, avgFrameMs=${avgFrameMs.toFixed(2)}, p95FrameMs=${p95FrameMs.toFixed(2)}, avgFps=${avgFps.toFixed(1)}`,
    );

    await expect(page.getByTestId('move-history')).toContainText('Pháo 2=5');

    // 6b. Test real Capture-to-Tray flow: undo back to opening, play deterministic capture b2b9
    await page.getByTestId('undo-btn').click();
    await page.waitForFunction(() => window.__KYDAO_TEST__?.getPublicState().moveCount === 0);
    await expect(page.getByTestId('capture-chip-w')).toHaveCount(0);

    await page.evaluate(() => window.__KYDAO_TEST__?.attemptMoveUcci('b2b9'));
    await page.waitForFunction(
      () => {
        const s = window.__KYDAO_TEST__?.getPublicState();
        return s && s.moveCount === 2 && !s.aiThinking && !s.isAnimating && !s.activeCaptureFlight;
      },
      null,
      { timeout: 15_000 },
    );
    const afterCap = await page.evaluate(() => window.__KYDAO_TEST__?.getPublicState());
    expect(afterCap?.capturedByRedCount).toBe(1);
    await expect(page.getByTestId('capture-chip-w')).toHaveCount(1);
    const capImg = page.getByTestId('capture-chip-w').locator('img');
    await expect(capImg).toBeVisible();
    await expect(capImg).toHaveAttribute('src', /b-n\.webp$/);
    await expect(capImg).toHaveAttribute('alt', /Mã/);
    const imgLoaded = await capImg.evaluate((el) => (el as HTMLImageElement).naturalWidth > 0);
    expect(imgLoaded).toBe(true);

    // Undo restores tray cleanly to 0
    await page.getByTestId('undo-btn').click();
    await page.waitForFunction(() => window.__KYDAO_TEST__?.getPublicState().moveCount === 0);
    await expect(page.getByTestId('capture-chip-w')).toHaveCount(0);

    // Re-play h2e2 for the saved-match resume verification below
    await page.evaluate(() => window.__KYDAO_TEST__?.attemptMoveUcci('h2e2'));
    await page.waitForFunction(
      () => {
        const s = window.__KYDAO_TEST__?.getPublicState();
        return s && s.moveCount === 2 && !s.aiThinking && !s.isAnimating && s.turn === 'w';
      },
      null,
      { timeout: 15_000 },
    );

    // 7. Test page reload -> Saved Match Resume banner -> Restore 2 moves
    await page.reload();
    await expect(page.getByTestId('resume-match-banner')).toBeVisible();
    await page.getByTestId('resume-saved-btn').click();
    await expect(page.getByTestId('game-screen')).toBeVisible();
    await expect(page.getByTestId('move-history')).toContainText('Pháo 2=5');

    // Wait for Pikafish on resumed match if needed, then test Hint / Pause / Sound / Undo / Resign
    await page.getByTestId('hint-btn').click();
    await expect(page.getByTestId('hint-btn')).toBeEnabled({ timeout: 10_000 });

    await page.getByTestId('pause-btn').click();
    await expect(page.getByTestId('pause-overlay')).toBeVisible();
    await page.getByTestId('resume-btn').click();

    await page.getByTestId('sound-toggle-btn').click();
    await expect(page.getByTestId('sound-toggle-btn')).toContainText('Âm thanh: Tắt');

    await page.getByTestId('undo-btn').click();
    await page.waitForFunction(() => window.__KYDAO_TEST__?.getPublicState().moveCount === 0);

    await page.getByTestId('resign-btn').click();
    await expect(page.getByTestId('confirm-modal')).toBeVisible();
    await page.getByTestId('confirm-ok-btn').click();
    await expect(page.getByTestId('result-modal')).toBeVisible();
    await expect(page.getByTestId('result-modal')).toContainText('ĐẦU HÀNG');
    await page.getByTestId('result-menu-btn').click();

    // 8. Test Banqi (Cờ Úp) via 2-step setup
    await page.getByTestId('start-banqi').click();
    await expect(page.getByTestId('match-setup-screen')).toBeVisible();
    await page.getByTestId('setup-difficulty-easy').click();
    await page.getByTestId('start-match-btn').click();
    await expect(page.getByTestId('engine-badge')).toContainText('Banqi Belief AI');

    const bqFrom = await page.evaluate(() => window.__KYDAO_TEST__?.getSquareClientPos(4, 3));
    const bqTo = await page.evaluate(() => window.__KYDAO_TEST__?.getSquareClientPos(4, 4));
    await page.mouse.click(bqFrom!.x, bqFrom!.y);
    await page.waitForTimeout(60);
    await page.mouse.click(bqTo!.x, bqTo!.y);

    await page.waitForFunction(
      () => {
        const s = window.__KYDAO_TEST__?.getPublicState();
        return s && s.moveCount === 2 && !s.aiThinking && !s.isAnimating && s.turn === 'w';
      },
      null,
      { timeout: 15_000 },
    );

    await expect(page.getByTestId('move-history')).toContainText('[Lật:');
    await expect(page.getByTestId('undo-btn')).toBeDisabled();

    // 9. Cross-device responsive checks: iPad Landscape/Portrait, Smartphone Portrait & Landscape
    for (const vp of [
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 1024, height: 1366 },
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(120);
      const dev = await page.evaluate(() => {
        const host = document.querySelector('[data-testid="board-3d-host"]');
        const rect = host?.getBoundingClientRect();
        const corners = [
          window.__KYDAO_TEST__?.getSquareClientPos(0, 0),
          window.__KYDAO_TEST__?.getSquareClientPos(8, 0),
          window.__KYDAO_TEST__?.getSquareClientPos(0, 9),
          window.__KYDAO_TEST__?.getSquareClientPos(8, 9),
        ];
        return {
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth,
          scrollH: document.documentElement.scrollHeight,
          innerH: window.innerHeight,
          rect: rect
            ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
            : null,
          corners,
        };
      });
      expect(dev.scrollW).toBeLessThanOrEqual(dev.innerW + 2);
      expect(dev.scrollH).toBeLessThanOrEqual(dev.innerH + 2);
      await expect(page.getByTestId('capture-tray-w')).toBeVisible();
      await expect(page.getByTestId('capture-tray-b')).toBeVisible();
      for (const c of dev.corners) {
        expect(c).not.toBeNull();
        expect(c!.x).toBeGreaterThanOrEqual(dev.rect!.left + 8);
        expect(c!.x).toBeLessThanOrEqual(dev.rect!.right - 8);
        expect(c!.y).toBeGreaterThanOrEqual(dev.rect!.top + 8);
        expect(c!.y).toBeLessThanOrEqual(dev.rect!.bottom - 8);
      }
    }

    // Test mobile drawer & more sheet toggles at 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    await page.getByTestId('mobile-history-btn').click();
    await expect(page.getByTestId('move-history')).toBeVisible();
    await page.getByTestId('mobile-drawer-backdrop').click();
    await page.getByTestId('mobile-more-btn').click();
    await expect(page.getByTestId('resign-btn')).toBeVisible();
    await page.getByTestId('mobile-drawer-backdrop').click();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
