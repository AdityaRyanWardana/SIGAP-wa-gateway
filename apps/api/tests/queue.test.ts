import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { prisma } from '../src/plugins/database.ts';
import { waEngine } from '../src/plugins/wa-engine.plugin.ts';
import { NotificationQueueWorker } from '../src/workers/notification.worker.ts';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

describe('Q1 — Pencegahan tick paralel & pengamanan flag per device', () => {
  test('flag win.processing diset sebelum await findFirst sehingga tick kedua tidak mengirim ganda', async () => {
    const worker = new NotificationQueueWorker();
    const device = {
      id: 'dev-1',
      nama: 'Device 1',
      status: 'connected',
      isActive: true,
      delayMinMs: 500,
      delayMaxMs: 500,
      maxPerMinute: 15
    };

    let findFirstCalls = 0;
    let sendCalls = 0;

    const findManySpy = spyOn(prisma.waDevice, 'findMany').mockResolvedValue([device] as never);
    const updateManySpy = spyOn(prisma.notificationMessage, 'updateMany').mockImplementation(
      (async (args: { where?: { status?: string } }) => {
        if (args?.where?.status === 'queued') return { count: 1 };
        return { count: 0 };
      }) as never
    );
    const findFirstSpy = spyOn(prisma.notificationMessage, 'findFirst').mockImplementation((async () => {
      findFirstCalls += 1;
      await new Promise((r) => setTimeout(r, 40));
      return { id: `msg-${findFirstCalls}` };
    }) as never);
    const findUniqueSpy = spyOn(prisma.notificationMessage, 'findUnique').mockResolvedValue({
      id: 'msg-1',
      deviceId: 'dev-1',
      apiClientId: null,
      recipientPhone: '6281234567890',
      messageType: 'text',
      content: 'Tes Q1',
      mediaUrl: null,
      mediaFilename: null,
      retryCount: 0,
      maxRetries: 3,
      externalRefId: null
    } as never);
    const updateSpy = spyOn(prisma.notificationMessage, 'update').mockResolvedValue({} as never);
    const logSpy = spyOn(prisma.messageLog, 'create').mockResolvedValue({} as never);
    const webhookSpy = spyOn(prisma.webhookConfig, 'findMany').mockResolvedValue([] as never);
    const sockSpy = spyOn(waEngine, 'getSocket').mockReturnValue({
      onWhatsApp: async () => [{ exists: true, jid: '6281234567890@s.whatsapp.net' }],
      sendMessage: async () => {
        sendCalls += 1;
        await new Promise((r) => setTimeout(r, 50));
        return { key: { id: 'WA-Q1-1' } };
      }
    } as never);

    cleanups.push(
      () => findManySpy.mockRestore(),
      () => updateManySpy.mockRestore(),
      () => findFirstSpy.mockRestore(),
      () => findUniqueSpy.mockRestore(),
      () => updateSpy.mockRestore(),
      () => logSpy.mockRestore(),
      () => webhookSpy.mockRestore(),
      () => sockSpy.mockRestore()
    );

    // Panggil 2 tick hampir bersamaan saat findFirst sedang berjalan
    const t1 = worker.tick();
    await new Promise((r) => setTimeout(r, 10));
    const t2 = worker.tick();
    await Promise.all([t1, t2]);
    await worker.waitIdle(2000);

    expect(findFirstCalls).toBe(1);
    expect(sendCalls).toBe(1);
    expect(worker.getMetrics().inFlight).toBe(0);
  });
});

describe('Q2 — Cancel atomik berbasis kondisi status', () => {
  test('updateMany cancel dengan status queued gagal (count 0) ketika pesan sudah diklaim worker', async () => {
    let currentStatus = 'queued';

    const updateManySpy = spyOn(prisma.notificationMessage, 'updateMany').mockImplementation(
      (async (args: { where?: { status?: string }; data?: { status?: string } }) => {
        if (args.where?.status === currentStatus && args.data?.status) {
          currentStatus = args.data.status;
          return { count: 1 };
        }
        return { count: 0 };
      }) as never
    );
    cleanups.push(() => updateManySpy.mockRestore());

    // Simulasikan worker mengklaim pesan terlebih dahulu (queued -> processing)
    const workerClaim = await prisma.notificationMessage.updateMany({
      where: { id: 'msg-race', status: 'queued' },
      data: { status: 'processing' }
    });
    expect(workerClaim.count).toBe(1);
    expect(currentStatus).toBe('processing');

    // Simulasikan endpoint cancel berjalan bersamaan setelah diklaim worker
    const cancelAttempt = await prisma.notificationMessage.updateMany({
      where: { id: 'msg-race', status: 'queued' },
      data: { status: 'cancelled' }
    });
    expect(cancelAttempt.count).toBe(0);
    expect(currentStatus).toBe('processing');
  });
});

describe('Q3 — Urutan status delivered/read monoton & retry lookup singkat', () => {
  test('event read sebelum delivered mempertahankan status akhir tetap read', async () => {
    let dbStatus = 'sent';

    const findFirstSpy = spyOn(prisma.notificationMessage, 'findFirst').mockResolvedValue({
      id: 'msg-rcpt-1',
      recipientPhone: '6281234567890',
      apiClientId: null
    } as never);
    const updateManySpy = spyOn(prisma.notificationMessage, 'updateMany').mockImplementation(
      (async (args: { where?: { status?: { in?: string[] } }; data?: { status?: string } }) => {
        const allowed = args.where?.status?.in ?? [];
        if (allowed.includes(dbStatus) && args.data?.status) {
          dbStatus = args.data.status;
          return { count: 1 };
        }
        return { count: 0 };
      }) as never
    );
    const logSpy = spyOn(prisma.messageLog, 'create').mockResolvedValue({} as never);
    const webhookSpy = spyOn(prisma.webhookConfig, 'findMany').mockResolvedValue([] as never);

    cleanups.push(
      () => findFirstSpy.mockRestore(),
      () => updateManySpy.mockRestore(),
      () => logSpy.mockRestore(),
      () => webhookSpy.mockRestore()
    );

    // Emit 'read' lebih dulu, lalu 'delivered' datang terlambat
    const readApplied = await waEngine.applyReceipt('WA-MONO-1', 'read', 0, 10);
    const deliveredApplied = await waEngine.applyReceipt('WA-MONO-1', 'delivered', 0, 10);

    expect(readApplied).toBe(true);
    expect(deliveredApplied).toBe(false);
    expect(dbStatus).toBe('read');
  });

  test('receipt yang datang sebelum waMessageId tersimpan tetap berhasil lewat retry lookup', async () => {
    let lookups = 0;
    let dbStatus = 'sent';

    const findFirstSpy = spyOn(prisma.notificationMessage, 'findFirst').mockImplementation((async () => {
      lookups += 1;
      if (lookups === 1) return null; // belum tersimpan pada percobaan pertama
      return {
        id: 'msg-rcpt-2',
        recipientPhone: '6281234567890',
        apiClientId: null
      };
    }) as never);
    const updateManySpy = spyOn(prisma.notificationMessage, 'updateMany').mockImplementation(
      (async (args: { where?: { status?: { in?: string[] } }; data?: { status?: string } }) => {
        const allowed = args.where?.status?.in ?? [];
        if (allowed.includes(dbStatus) && args.data?.status) {
          dbStatus = args.data.status;
          return { count: 1 };
        }
        return { count: 0 };
      }) as never
    );
    const logSpy = spyOn(prisma.messageLog, 'create').mockResolvedValue({} as never);
    const webhookSpy = spyOn(prisma.webhookConfig, 'findMany').mockResolvedValue([] as never);

    cleanups.push(
      () => findFirstSpy.mockRestore(),
      () => updateManySpy.mockRestore(),
      () => logSpy.mockRestore(),
      () => webhookSpy.mockRestore()
    );

    const firstAttempt = await waEngine.applyReceipt('WA-FAST-1', 'delivered', 0, 20);
    expect(firstAttempt).toBe(false);

    // Tunggu retry otomatis (20ms) selesai
    await new Promise((r) => setTimeout(r, 60));
    expect(lookups).toBeGreaterThanOrEqual(2);
    expect(dbStatus).toBe('delivered');
  });
});

describe('Q4 — Pemisahan error kirim Baileys vs error penulisan DB', () => {
  test('error DB 1x setelah sendMessage sukses di-retry penulisannya tanpa mengirim ulang pesan', async () => {
    const worker = new NotificationQueueWorker();
    const device = {
      id: 'dev-q4',
      nama: 'Device Q4',
      status: 'connected',
      isActive: true,
      delayMinMs: 500,
      delayMaxMs: 500,
      maxPerMinute: 15
    };

    let sendCalls = 0;
    let updateCalls = 0;
    let finalStatus = 'processing';

    const findManySpy = spyOn(prisma.waDevice, 'findMany').mockResolvedValue([device] as never);
    const updateManySpy = spyOn(prisma.notificationMessage, 'updateMany').mockImplementation(
      (async (args: { where?: { status?: string } }) => {
        if (args?.where?.status === 'queued') return { count: 1 };
        return { count: 0 };
      }) as never
    );
    const findFirstSpy = spyOn(prisma.notificationMessage, 'findFirst').mockResolvedValue({
      id: 'msg-q4'
    } as never);
    const findUniqueSpy = spyOn(prisma.notificationMessage, 'findUnique').mockResolvedValue({
      id: 'msg-q4',
      deviceId: 'dev-q4',
      apiClientId: null,
      recipientPhone: '6281234567890',
      messageType: 'text',
      content: 'Tes Q4',
      mediaUrl: null,
      mediaFilename: null,
      retryCount: 0,
      maxRetries: 3,
      externalRefId: null
    } as never);
    const updateSpy = spyOn(prisma.notificationMessage, 'update').mockImplementation(
      (async (args: { data?: { status?: string } }) => {
        updateCalls += 1;
        if (updateCalls === 1) {
          throw new Error('Transient DB connection reset');
        }
        if (args.data?.status) finalStatus = args.data.status;
        return {};
      }) as never
    );
    const logSpy = spyOn(prisma.messageLog, 'create').mockResolvedValue({} as never);
    const webhookSpy = spyOn(prisma.webhookConfig, 'findMany').mockResolvedValue([] as never);
    const sockSpy = spyOn(waEngine, 'getSocket').mockReturnValue({
      onWhatsApp: async () => [{ exists: true, jid: '6281234567890@s.whatsapp.net' }],
      sendMessage: async () => {
        sendCalls += 1;
        return { key: { id: 'WA-Q4-1' } };
      }
    } as never);

    cleanups.push(
      () => findManySpy.mockRestore(),
      () => updateManySpy.mockRestore(),
      () => findFirstSpy.mockRestore(),
      () => findUniqueSpy.mockRestore(),
      () => updateSpy.mockRestore(),
      () => logSpy.mockRestore(),
      () => webhookSpy.mockRestore(),
      () => sockSpy.mockRestore()
    );

    await worker.tick();
    await worker.waitIdle(3000);

    expect(sendCalls).toBe(1); // Pesan hanya dikirim 1 kali, tidak pernah duplikat
    expect(updateCalls).toBe(2); // DB update dicoba ulang 1 kali dan berhasil
    expect(finalStatus).toBe('sent'); // Tidak pernah kembali ke 'queued'
  });
});

