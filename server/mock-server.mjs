// Tiny mock upload endpoint. No dependencies: `npm run server`
// Env: PORT (default 8787), FAIL_RATE 0..1 (default 0.35) - random HTTP 500s
// so retry/error states are visible in the demo. FAIL_RATE=0 always succeeds,
// FAIL_RATE=1 always fails. Idempotent on Idempotency-Key / form id.
import http from 'node:http';
const port = Number(process.env.PORT ?? 8787);
const failRate = Number(process.env.FAIL_RATE ?? 0.35);
const received = new Map(); // id -> {bytes, at, attempts}
const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,idempotency-key');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method === 'GET' && req.url === '/health')
    { res.writeHead(200, {'Content-Type':'application/json'}); return res.end(JSON.stringify({ok:true,failRate})); }
  if (req.method === 'GET' && req.url === '/uploads')
    { res.writeHead(200, {'Content-Type':'application/json'});
      return res.end(JSON.stringify([...received.entries()].map(([id,v])=>({id,...v})))); }
  if (req.method === 'POST' && req.url === '/upload') {
    let bytes = 0; req.on('data', c => bytes += c.length);
    req.on('end', () => {
      const id = req.headers['idempotency-key'] ?? 'unknown';
      const prev = received.get(id);
      if (prev) { // duplicate retry of an already-stored capture: confirm, don't store twice
        res.writeHead(200, {'Content-Type':'application/json'});
        return res.end(JSON.stringify({ok:true,duplicate:true,id}));
      }
      if (Math.random() < failRate) {
        console.log(`FAIL  ${id} (${bytes} bytes) -> 500 (simulated)`);
        res.writeHead(500, {'Content-Type':'application/json'});
        return res.end(JSON.stringify({ok:false,error:'Simulated server error'}));
      }
      received.set(id, { bytes, at: new Date().toISOString() });
      console.log(`OK    ${id} (${bytes} bytes) stored. Total: ${received.size}`);
      res.writeHead(201, {'Content-Type':'application/json'});
      res.end(JSON.stringify({ok:true,id}));
    });
    return;
  }
  res.writeHead(404); res.end('not found');
});
server.listen(port, () => console.log(`Mock upload server on http://localhost:${port}  FAIL_RATE=${failRate}`));
