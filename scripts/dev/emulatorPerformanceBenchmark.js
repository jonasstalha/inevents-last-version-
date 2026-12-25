const admin = require('../../functions/node_modules/firebase-admin');

const PROJECT_ID = 'demo-in-events-staging';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

const app = admin.apps.length
  ? admin.app()
  : admin.initializeApp({ projectId: PROJECT_ID });
const db = admin.firestore(app);

const DATASETS = [10, 100, 1000, 10000];

async function commitWrites(writes) {
  for (let index = 0; index < writes.length; index += 400) {
    const batch = db.batch();
    for (const write of writes.slice(index, index + 400)) {
      batch.set(write.ref, write.data);
    }
    await batch.commit();
  }
}

async function seedDataset(total) {
  const artistCount = Math.ceil(total / 10);
  const writes = [];

  for (let artistIndex = 0; artistIndex < artistCount; artistIndex += 1) {
    const artistId = `benchmark-artist-${artistIndex}`;
    writes.push({
      ref: db.collection('benchmarkUsers').doc(artistId),
      data: {
        role: 'artist',
        name: `Benchmark Artist ${artistIndex}`,
      },
    });

    for (let serviceIndex = 0; artistIndex * 10 + serviceIndex < total && serviceIndex < 10; serviceIndex += 1) {
      const absoluteIndex = artistIndex * 10 + serviceIndex;
      const serviceId = `benchmark-service-${absoluteIndex}`;
      const data = {
        name: `Benchmark Service ${absoluteIndex}`,
        category: 'Benchmark',
        status: 'approved',
        price: 100 + (absoluteIndex % 100),
        artistId,
        createdAt: admin.firestore.Timestamp.now(),
      };
      writes.push({
        ref: db.collection('benchmarkUsers').doc(artistId).collection('benchmarkServices').doc(serviceId),
        data,
      });
      writes.push({
        ref: db.collection('benchmarkServices').doc(serviceId),
        data,
      });
    }
  }

  await commitWrites(writes);
  return artistCount;
}

async function benchmarkTopLevel() {
  const start = process.hrtime.bigint();
  const snapshot = await db.collection('benchmarkServices').limit(300).get();
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  const payloadBytes = snapshot.docs.reduce(
    (sum, document) => sum + Buffer.byteLength(JSON.stringify(document.data()), 'utf8'),
    0,
  );
  return {
    elapsedMs,
    documents: snapshot.size,
    estimatedPayloadBytes: payloadBytes,
  };
}

async function benchmarkNested() {
  const start = process.hrtime.bigint();
  const artistSnapshot = await db.collection('benchmarkUsers')
    .where('role', '==', 'artist')
    .limit(300)
    .get();
  const nestedSnapshots = await Promise.all(
    artistSnapshot.docs.map((artist) =>
      artist.ref.collection('benchmarkServices').limit(300).get(),
    ),
  );
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  let nestedDocuments = 0;
  let payloadBytes = 0;
  for (const snapshot of nestedSnapshots) {
    const remaining = 300 - nestedDocuments;
    if (remaining <= 0) break;
    const docs = snapshot.docs.slice(0, remaining);
    nestedDocuments += docs.length;
    for (const document of docs) {
      payloadBytes += Buffer.byteLength(JSON.stringify(document.data()), 'utf8');
    }
  }
  payloadBytes += Buffer.byteLength(JSON.stringify(
    artistSnapshot.docs.map((document) => document.data()),
  ), 'utf8');

  return {
    elapsedMs,
    artists: artistSnapshot.size,
    nestedQueries: nestedSnapshots.length,
    nestedDocuments,
    estimatedPayloadBytes: payloadBytes,
  };
}

async function main() {
  const results = [];
  for (const total of DATASETS) {
    const artistCount = await seedDataset(total);
    const topLevelCold = await benchmarkTopLevel();
    const nestedCold = await benchmarkNested();
    const topLevelWarm = await benchmarkTopLevel();
    const nestedWarm = await benchmarkNested();
    results.push({
      requestedDocuments: total,
      artistCount,
      topLevelCold,
      nestedCold,
      topLevelWarm,
      nestedWarm,
    });
  }
  console.log(JSON.stringify({ projectId: PROJECT_ID, results }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
