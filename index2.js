// ---------------------------------------------------------------
//  index2.js  (ES‑module version – only Redis calls changed)
// ---------------------------------------------------------------
import 'dotenv/config';
import express from 'express';
import http from 'http';
import { Server as SocketIO } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import pug from 'pug';
import { Redis } from '@upstash/redis';
import Groq from 'groq-sdk';

// -----------------------------------------------------------------
//  __dirname in ES‑module land
// -----------------------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// -----------------------------------------------------------------
//  Express & Socket.io setup
// -----------------------------------------------------------------
const app = express();
const server = http.createServer(app);
const io = new SocketIO(server);

// -----------------------------------------------------------------
//  View engine (Pug)
// -----------------------------------------------------------------
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'pug');

// -----------------------------------------------------------------
//  Static assets
// -----------------------------------------------------------------
app.use(express.static(path.join(__dirname, 'dist')));

// -----------------------------------------------------------------
//  Body parsers (needed for POST /savetodos)
// -----------------------------------------------------------------
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// -----------------------------------------------------------------
//  Upstash Redis client (same as before, just the API changes)
// -----------------------------------------------------------------
const client = new Redis({
  url: 'https://neat-mackerel-19551.upstash.io',
  token: process.env.UPSTASH_PASS,
});

// -----------------------------------------------------------------
//  Routes – **all Redis calls are now lower‑case & promise‑based**
// -----------------------------------------------------------------

// Home – render the main page with the members of the set `sometext`
app.get('/home', async (req, res) => {
  try {
    const texts = await client.smembers('sometext'); // ← changed
    console.log('SMEMBERS result →', texts);
    res.render('index', { title: 'Game World Navigation', texts });
  } catch (err) {
    console.error('Redis error (smembers):', err);
    res.status(500).send('Redis error');
  }
});

// Cart – list *all* keys (you used `client.keys` already, just make it async)
app.get('/cart', async (req, res) => {
  try {
    const keys = await client.keys('*'); // ← changed
    console.log('All keys →', keys);
    res.json({ keys });
  } catch (err) {
    console.error('Redis error (keys):', err);
    res.status(500).send('Redis error');
  }
});

// Root – same as `/home` but kept for backward compatibility
app.get('/', async (req, res) => {
  try {
    const texts = await client.smembers('sometext'); // ← changed
    console.log('SMEMBERS (root) →', texts);
    res.render('index', { title: 'Game World Navigation', texts });
  } catch (err) {
    console.error('Redis error (root):', err);
    res.status(500).send('Redis error');
  }
});

// -----------------------------------------------------------------
//  Socket.io – all Redis calls become async as well
// -----------------------------------------------------------------
io.on('connection', (socket) => {
  console.log('a user connected');

  // -------------------------------------------------------------
  //  navigate – unchanged (still uses Groq)
  // -------------------------------------------------------------
  socket.on('navigate', (direction) => {
    talk_Grok(direction).then((repl) => {
      try {
        currentState = JSON.parse(repl);
        socket.emit('update', currentState);
      } catch (e) {
        console.error('Failed to parse AI reply as JSON:', e);
      }
    });
  });

  // -------------------------------------------------------------
  //  requestmore – unchanged (still uses Groq)
  // -------------------------------------------------------------
  socket.on('requestmore', async (paragraph) => {
    const chatCompletion = await groq.chat.completions.create({
      messages: prepare_messages(paragraph),
      model: 'llama3-70b-8192',
      temperature: 0.5,
      max_tokens: 3370,
      top_p: 1,
      stream: true,
    });

    for await (const chunk of chatCompletion) {
      const word = chunk.choices[0]?.delta?.content || '';
      socket.emit('word', word);
    }
  });

  // -------------------------------------------------------------
  //  savetodos – store a JSON string in a list called `user_msgs`
  // -------------------------------------------------------------
  socket.on('savetodos', async (usersList) => {
    try {
      // `rpush` takes (key, value) – value can be any JSON‑serialisable thing
      await client.rpush('user_msgs', JSON.stringify(usersList));
      console.log('Saved user list to Redis');
    } catch (err) {
      console.error('Redis RPUSH error:', err);
    }
  });

  // -------------------------------------------------------------
  //  save_text_extra – add a new snippet to the set `sometext`
  // -------------------------------------------------------------
  socket.on('save_text_extra', async (paragraph) => {
    try {
      await client.sadd('sometext', paragraph); // ← changed
      console.log('Saved extra text to Redis set "sometext"');
    } catch (err) {
      console.error('Redis SADD error:', err);
    }
  });

  socket.on('disconnect', () => console.log('user disconnected'));
});

// -----------------------------------------------------------------
//  Helper functions that still use the client (now async)
// -----------------------------------------------------------------
async function form_assistant_message(reqid) {
  // Returns an array of messages ready for Groq
  const msgs = await client.lrange('user_msgs', 0, -1); // ← changed
  console.log('User msgs from Redis →', msgs);
  return [
    {
      role: 'system',
      content:
        'respond with a thought process of what a user may want, then a greeting and a concise brief of what is to do today.',
    },
    {
      role: 'user',
      content: msgs.join('-'), // you can format however you like
    },
  ];
}

// -----------------------------------------------------------------
//  Routes that use the helper above
// -----------------------------------------------------------------
app.get('/brief/:id', async (req, res) => {
  const query = req.params.id;
  try {
    const userMsgs = await client.lrange('user_msgs', 0, -1); // ← changed
    const messages = [
      {
        role: 'system',
        content:
          'respond with a thought process of what a user may want, then a greeting and a concise brief of what is to do today.',
      },
      {
        role: 'user',
        content: `${userMsgs.join('-')} last user query: ${query}`,
      },
    ];
    const repl = await talk_Grok_at_once_fast(messages);
    res.render('index_assist', {
      title: 'Game World Navigation',
      snip: query,
      intro: repl,
      snippets: userMsgs,
    });
  } catch (err) {
    console.error('Error in /brief route:', err);
    res.status(500).send('Something went wrong');
  }
});

// -----------------------------------------------------------------
//  The rest of your AI‑related functions stay exactly the same
// -----------------------------------------------------------------
async function talk_Grok(topic) {
  const messages = form_message(topic);
  const chatCompletion = await groq.chat.completions.create({
    messages,
    model: 'llama3-70b-8192',
    temperature: 0.5,
    max_tokens: 3370,
    top_p: 1,
    stream: true,
  });
  let ai_result = '';
  for await (const chunk of chatCompletion) {
    const part = chunk.choices[0]?.delta?.content || '';
    process.stdout.write(part);
    ai_result += part;
  }
  return ai_result;
}

// (other functions `prepare_messages`, `talk_Grok_at_once_fast`, … stay unchanged)

// -----------------------------------------------------------------
//  Server start
// -----------------------------------------------------------------
const PORT = process.env.PORT || 3000;
server.listen(PORT, () =>
  console.log(`🚀 Server listening on http://localhost:${PORT}`)
);
