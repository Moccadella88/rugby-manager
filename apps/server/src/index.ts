import cors from '@fastify/cors';
import Fastify from 'fastify';
import { Server } from 'socket.io';
import { RuleError, type ClientToServer, type ServerToClient } from '@rugby/shared';
import { existsSync } from 'node:fs';
import { MatchStore } from './matches.ts';

// .env aus dem Projektordner laden, falls vorhanden (node --watch kommt mit fehlender --env-file nicht klar)
const envFile = new URL('../../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const PORT = Number(process.env.PORT ?? 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';

const app = Fastify({ logger: true });
await app.register(cors, { origin: CLIENT_ORIGIN });

const store = new MatchStore();

app.get('/api/health', async () => ({ ok: true }));

app.get<{ Params: { id: string } }>('/api/matches/:id', async (req, reply) => {
  const state = store.get(req.params.id);
  if (!state) return reply.code(404).send({ message: 'Match nicht gefunden.' });
  return state;
});

await app.ready();

// Socket.IO hängt am selben HTTP-Server wie Fastify
const io = new Server<ClientToServer, ServerToClient>(app.server, { cors: { origin: CLIENT_ORIGIN } });

io.on('connection', socket => {
  socket.on('match:create', (msg, ack) => {
    try {
      const res = store.create(msg?.seed, msg?.lineup, msg?.minutes, msg?.club, { opp: msg?.opp, away: msg?.away, final: msg?.final, user: msg?.user, custom: msg?.custom, oppRoster: msg?.oppRoster, venue: (msg as { venue?: unknown } | undefined)?.venue });
      void socket.join(res.state.id);
      ack({ ok: true, matchId: res.state.id });
      socket.emit('match:update', res);
    } catch (err) {
      ack({ ok: false, message: err instanceof Error ? err.message : 'Fehler beim Anlegen' });
    }
  });

  socket.on('match:command', ({ matchId, command }) => {
    try {
      // Der Server würfelt: Der Client schickt nur Befehle, nie Ergebnisse.
      const res = store.command(matchId, command);
      io.to(matchId).emit('match:update', res);
    } catch (err) {
      const message = err instanceof RuleError ? err.message : 'Interner Fehler';
      if (!(err instanceof RuleError)) app.log.error(err);
      socket.emit('match:error', { message });
    }
  });
});

await app.listen({ port: PORT, host: '0.0.0.0' });
