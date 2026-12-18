import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __KYDAO_TEST__?: {
      getSquareClientPos: (file: number, rank: number) => { x: number; y: number } | null;
      getPublicState: () => {
        screen: string;
        mode: 'xiangqi' | 'banqi';
        turn: 'w' | 'b';
        aiThinking: boolean;
        moveCount: number;
        engineTier: string;
        over: boolean;
        inCheck: boolean;
        canUndo: boolean;
      };
    };
  }
}

test.describe('Kỳ Đạo E2E, Pikafish WASM & Performance Verification', () => {
  test('renders Mode Select, verifies COOP/COEP + Pikafish WASM, plays Xiangqi & Banqi, and measures FPS', async ({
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
    await expect(page.getByRole('heading', { name: 'KỲ ĐẠO' })).toBeVisible();
    await expect(page.getByTestId('mode-card-xiangqi')).toBeVisible();
    await expect(page.getByTestId('mode-card-banqi')).toBeVisible();

    // Verify both 3D preview canvases mounted
    await expect(page.locator('canvas')).toHaveCount(2);

    // Verify cross-origin isolation is active under preview headers
    const isolated = await page.evaluate(() => window.crossOriginIsolated);
    expect(isolated).toBe(true);

    // Start Xiangqi match
    await page.getByTestId('start-xiangqi').click();
    await expect(page.getByTestId('game-screen')).toBeVisible();
    await expect(page.getByTestId('clock-total-b')).toHaveText('15:00');
    await expect(page.getByTestId('clock-total-w')).toHaveText(/^(15:00|14:5\d)$/);
    await expect(page.getByTestId('clock-turn-w')).toHaveText(/^(01:00|00:5\d)$/);

    // Verify desktop zero-scroll requirement
    const desktopOverflow = await page.evaluate(() => ({
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
    }));
    expect(desktopOverflow.scrollH).toBeLessThanOrEqual(desktopOverflow.innerH + 2);

    // Wait for Pikafish NNUE WASM to finish loading (12.6 MB local fetch)
    await page.waitForFunction(
      () => window.__KYDAO_TEST__?.getPublicState().engineTier === 'pikafish-wasm',
      null,
      { timeout: 25_000 },
    );
    const pikafishReadyMs = Date.now() - loadStart;
    await expect(page.getByTestId('engine-badge')).toContainText('Pikafish NNUE WASM');

    // Start rAF frame-time measurement during move animation + Pikafish AI search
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

    // Click Red's right Cannon (file 7, rank 2 -> file 4, rank 2: Pháo 2 bình 5)
    const fromPos = await page.evaluate(() => window.__KYDAO_TEST__?.getSquareClientPos(7, 2));
    const toPos = await page.evaluate(() => window.__KYDAO_TEST__?.getSquareClientPos(4, 2));
    expect(fromPos).not.toBeNull();
    expect(toPos).not.toBeNull();

    await page.mouse.click(fromPos!.x, fromPos!.y);
    await page.waitForTimeout(80);
    await page.mouse.click(toPos!.x, toPos!.y);

    // Wait for Pikafish AI to respond (2 total half-moves) and finish move animation
    await page.waitForFunction(
      () => {
        const s = window.__KYDAO_TEST__?.getPublicState();
        return s && s.moveCount === 2 && !s.aiThinking && s.turn === 'w';
      },
      null,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(450);

    const frameDurations = await page.evaluate(() => {
      return (window as unknown as { __perfStop?: () => number[] }).__perfStop?.() ?? [];
    });
    const validFrames = frameDurations.slice(1);
    const avgFrameMs =
      validFrames.reduce((a, b) => a + b, 0) / Math.max(1, validFrames.length);
    const sorted = [...validFrames].sort((a, b) => a - b);
    const p95FrameMs = sorted[Math.floor(sorted.length * 0.95)] ?? avgFrameMs;
    const avgFps = 1000 / Math.max(1, avgFrameMs);

    console.log(
      `[QA PERF] pikafishReadyMs=${pikafishReadyMs}, frames=${validFrames.length}, avgFrameMs=${avgFrameMs.toFixed(2)}, p95FrameMs=${p95FrameMs.toFixed(2)}, avgFps=${avgFps.toFixed(1)}`,
    );

    await expect(page.getByTestId('move-history')).toContainText('Pháo 2=5');

    // Test Hint button
    await page.getByTestId('hint-btn').click();
    await expect(page.getByTestId('hint-btn')).toBeEnabled({ timeout: 10_000 });

    // Test Pause & Resume
    await page.getByTestId('pause-btn').click();
    await expect(page.getByTestId('pause-overlay')).toBeVisible();
    await page.getByTestId('resume-btn').click();
    await expect(page.getByTestId('pause-overlay')).toBeHidden();

    // Test Sound toggle
    await page.getByTestId('sound-toggle-btn').click();
    await expect(page.getByTestId('sound-toggle-btn')).toContainText('Âm thanh: Tắt');
    await page.getByTestId('sound-toggle-btn').click();

    // Test Undo restores back to 0 moves
    await page.getByTestId('undo-btn').click();
    await page.waitForFunction(() => window.__KYDAO_TEST__?.getPublicState().moveCount === 0);

    // Resign confirmation -> Result modal -> Return to menu
    await page.getByTestId('resign-btn').click();
    await expect(page.getByTestId('confirm-modal')).toBeVisible();
    await page.getByTestId('confirm-ok-btn').click();
    await expect(page.getByTestId('result-modal')).toBeVisible();
    await page.getByTestId('result-menu-btn').click();
    await expect(page.getByTestId('mode-card-banqi')).toBeVisible();

    // Switch to Banqi (Cờ Úp)
    await page.getByTestId('start-banqi').click();
    await expect(page.getByTestId('engine-badge')).toContainText('Banqi Belief AI');

    // Click Red center hidden pawn (file 4, rank 3) -> move to (file 4, rank 4)
    const bqFrom = await page.evaluate(() => window.__KYDAO_TEST__?.getSquareClientPos(4, 3));
    const bqTo = await page.evaluate(() => window.__KYDAO_TEST__?.getSquareClientPos(4, 4));
    await page.mouse.click(bqFrom!.x, bqFrom!.y);
    await page.waitForTimeout(80);
    await page.mouse.click(bqTo!.x, bqTo!.y);

    // Wait for Banqi AI reply
    await page.waitForFunction(
      () => {
        const s = window.__KYDAO_TEST__?.getPublicState();
        return s && s.moveCount === 2 && !s.aiThinking && s.turn === 'w';
      },
      null,
      { timeout: 15_000 },
    );

    await expect(page.getByTestId('move-history')).toContainText('[Lật:');
    // Undo must be blocked after hidden piece reveal
    await expect(page.getByTestId('undo-btn')).toBeDisabled();

    // Mobile responsive check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobileOverflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    expect(mobileOverflow.scrollW).toBeLessThanOrEqual(mobileOverflow.innerW + 2);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
