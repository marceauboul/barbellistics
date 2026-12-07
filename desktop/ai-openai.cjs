// OpenAI with the user's own API key: workout extraction, short notes and voice transcription.
const { ProtectedVault } = require('./credentials.cjs');
const http = require('./ai-http.cjs');
const { SYSTEM_PROMPT, STRICT_WORKOUT_SCHEMA, ANALYSIS_PROMPT, ANALYSIS_SCHEMA } = require('./ai-schema.cjs');
const { validateParseInput, parseInstruction, validateWorkout, validateNote, notePrompt, usageOf, canceled, validateAnalysis } = require('./ai.cjs');

const MODEL = 'gpt-6.1-terra';
const MODEL_LABEL = 'GPT-6.1 Terra';
const TRANSCRIBE_MODEL = 'gpt-transcribe';
const PROVIDER = { provider: 'OpenAI', model: MODEL, modelLabel: MODEL_LABEL };
// Gym vocabulary helps the transcriber with numbers, units and lift names.
const VOICE_PROMPT = 'A lifter describing a workout log: exercises, sets, reps, weights in kg or lb, RPE, AMRAP, EMOM, '
  + 'for time, rounds. Examples: back squat 3 by 5 at 100 kilos, deadlift 180, bench press, pull-ups, thrusters, wall balls.';
const BILLING_CODES = new Set(['insufficient_quota', 'credit_balance_exhausted', 'organization_spend_limit_exceeded',
  'project_spend_limit_exceeded', 'api_key_spend_limit_exceeded', 'organization_usage_limit_exceeded']);

function validateKey(value) {
  if (typeof value !== 'string' || !/^sk-[A-Za-z0-9_-]{20,500}$/.test(value.trim())) throw new Error('Paste an OpenAI API key starting with sk-.');
  return value.trim();
}

class OpenAIVault extends ProtectedVault {
  constructor(file, safeStorage, platform = process.platform) {
    super(file, safeStorage, platform, { validate: validateKey, encode: value => value, decode: value => value,
      missing: 'Connect your OpenAI API key in Settings → AI first.',
      unreadable: 'The saved OpenAI key could not be unlocked. Reconnect it in Settings → AI.' });
  }
}

function friendly(error, action = 'request') {
  if (error?.canceled) return error;
  if (error?.kind === 'canceled') return canceled('OpenAI');
  if (error?.kind === 'timeout') return new Error(`OpenAI took too long to answer. Try again${action === 'parse' ? ' with a shorter workout' : ''}.`);
  if (error?.kind === 'network') return new Error('Could not reach OpenAI. Check your internet connection and try again.');
  if (error?.kind === 'too-large') return new Error('OpenAI returned too much data. Try a shorter workout.');
  if (error?.kind === 'unreadable') return new Error('OpenAI returned an unreadable response. Try again.');
  if (!(error instanceof http.ProviderHTTPError)) return error;
  const { status, code, type } = error;
  if (status === 401) return new Error('OpenAI rejected this API key. Check it in the OpenAI dashboard.');
  if (status === 403) return new Error('OpenAI blocked this request for your account, project or region.');
  if (status === 404) return new Error(`${MODEL_LABEL} is unavailable for this key. Check model access for your OpenAI project.`);
  if (status === 429 && (BILLING_CODES.has(code) || BILLING_CODES.has(type))) return new Error('Your OpenAI account is out of credits or reached a spending limit. Check billing in the OpenAI dashboard.');
  if (status === 429) return new Error('OpenAI is rate limiting this key. Wait a minute and try again.');
  if (status === 413) return new Error('The request is too large. Use fewer or smaller photos, or a shorter recording.');
  if (status === 400) return new Error(`OpenAI could not accept this ${action === 'transcribe' ? 'recording' : 'request'}. Check its size and format.`);
  return new Error('OpenAI is unavailable right now. Try again later.');
}

// Responses API output: the text lives in a "message" item, after any reasoning items.
function outputText(json) {
  if (json?.status === 'incomplete') throw new Error('The answer was cut off. Try a shorter workout or section.');
  if (json?.status && json.status !== 'completed') throw new Error('OpenAI did not finish the request. Try again.');
  const parts = (Array.isArray(json?.output) ? json.output : []).filter(item => item?.type === 'message')
    .flatMap(item => Array.isArray(item.content) ? item.content : []);
  if (parts.some(part => part?.type === 'refusal')) throw new Error('OpenAI declined this request. Try a different description.');
  return parts.filter(part => part?.type === 'output_text' && typeof part.text === 'string').map(part => part.text).join('');
}

function responseContent(input) {
  return [...input.images.map(image => ({ type: 'input_image', image_url: `data:${image.media_type};base64,${image.data}` })),
    { type: 'input_text', text: parseInstruction(input) }];
}

class OpenAIProvider {
  constructor(vault, request = http.request) { this.id = 'openai'; this.vault = vault; this.request = request; }
  async info() {
    return { id: 'openai', name: 'OpenAI', configured: this.vault.configured(), model: MODEL, modelLabel: MODEL_LABEL,
      billing: 'OpenAI', images: true, transcribe: true };
  }
  headers(key, json = true) { return { authorization: `Bearer ${key}`, ...(json ? { 'content-type': 'application/json' } : {}) }; }
  async call(options, action) {
    try { return await this.request({ host: 'api.openai.com', ...options }); }
    catch (error) { throw friendly(error, action); }
  }
  async connect(candidate, signal) {
    const key = validateKey(candidate);
    await this.vault.available();
    await this.check(key, signal);
    await this.vault.save(key, signal);
  }
  async check(key, signal) {
    const { json } = await this.call({ path: `/v1/models/${MODEL}`, headers: this.headers(key, false), signal, timeout: 20000 }, 'connect');
    if (signal?.aborted) throw canceled('OpenAI');
    if (typeof json?.id !== 'string') throw new Error('OpenAI returned an unexpected connection response.');
  }
  async test(signal) { await this.check(await this.vault.read(), signal); }
  async remove() { this.vault.remove(); return { revoked: true }; }
  async respond(key, body, signal, action) {
    const { json } = await this.call({ path: '/v1/responses', method: 'POST', headers: this.headers(key),
      body: JSON.stringify({ model: MODEL, store: false, ...body }), signal, timeout: 60000 }, action);
    if (signal.aborted) throw canceled('OpenAI');
    return json;
  }
  async parse(input, signal) {
    const valid = validateParseInput(input);
    const key = await this.vault.read();
    if (signal.aborted) throw canceled('OpenAI');
    const json = await this.respond(key, { instructions: SYSTEM_PROMPT, max_output_tokens: 8000,
      input: [{ role: 'user', content: responseContent(valid) }],
      text: { format: { type: 'json_schema', name: 'record_workout', schema: STRICT_WORKOUT_SCHEMA, strict: true } } }, signal, 'parse');
    let data;
    try { data = JSON.parse(outputText(json)); }
    catch (error) { throw /cut off|declined|finish/.test(error.message) ? error : new Error('OpenAI returned an invalid workout. Try a clearer photo or description.'); }
    return validateWorkout(data, PROVIDER, json?.usage);
  }
  async note(kind, facts, signal) {
    const key = await this.vault.read();
    const json = await this.respond(key, { instructions: notePrompt(kind), max_output_tokens: 1200,
      input: [{ role: 'user', content: [{ type: 'input_text', text: facts }] }] }, signal, 'note');
    return { text: validateNote(outputText(json)), usage: usageOf(json?.usage) };
  }
  async analyze(message, signal) {
    const key = await this.vault.read();
    const json = await this.respond(key, { instructions: ANALYSIS_PROMPT, max_output_tokens: 12000,
      input: [{ role: 'user', content: [{ type: 'input_text', text: message }] }],
      text: { format: { type: 'json_schema', name: 'workout_analysis', schema: ANALYSIS_SCHEMA, strict: true } } }, signal, 'note');
    let data;
    try { data = JSON.parse(outputText(json)); }
    catch (error) { throw /cut off|declined|finish/.test(error.message) ? error : new Error('OpenAI returned an unreadable analysis. Try again.'); }
    return { analysis: validateAnalysis(data, 'OpenAI'), usage: usageOf(json?.usage), modelLabel: MODEL_LABEL };
  }
  async transcribe(audio, signal) {
    const key = await this.vault.read();
    if (signal.aborted) throw canceled('OpenAI');
    const form = http.multipart([
      { name: 'model', value: TRANSCRIBE_MODEL },
      { name: 'prompt', value: VOICE_PROMPT },
      { name: 'response_format', value: 'json' },
      { name: 'file', filename: audio.filename, type: audio.type, value: audio.buffer },
    ]);
    const { json } = await this.call({ path: '/v1/audio/transcriptions', method: 'POST',
      headers: { ...this.headers(key, false), 'content-type': form.contentType }, body: form.body, signal, timeout: 90000 }, 'transcribe');
    if (signal.aborted) throw canceled('OpenAI');
    if (typeof json?.text !== 'string') throw new Error('OpenAI returned an unreadable transcript. Try again.');
    const text = json.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 10000);
    if (!text) throw new Error('No speech was recognised. Speak closer to the microphone and try again.');
    return { text, provider: 'OpenAI', model: TRANSCRIBE_MODEL };
  }
}

module.exports = { OpenAIProvider, OpenAIVault, validateKey, outputText, friendly, MODEL, TRANSCRIBE_MODEL };
