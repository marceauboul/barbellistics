import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../exercise-guide/data.js', import.meta.url), 'utf8'), { window });
runInNewContext(readFileSync(new URL('../../js/local-exercise-guide.js', import.meta.url), 'utf8'), { window });
const { match, normalize, tokens } = window.BarbellisticsExerciseGuide;
const data = window.BarbellisticsExerciseGuideData;
const title = (name, equipment) => match(name, equipment, data)?.exercise.title ?? null;

test('names normalise spellings, plurals and common abbreviations', () => {
  assert.equal(normalize('Dead-Lifts (Barbell)'), 'deadlift barbell');
  assert.equal(normalize('Pull-ups'), 'pullup');
  assert.equal(normalize('DB RDL'), 'dumbbell romanian deadlift');
  assert.equal(normalize('Seated Overhead Press'), 'seated shoulderpress');
  assert.equal(normalize('Overhead Press'), 'standing shoulderpress');
  assert.equal(normalize('Incline Fly’s'), 'incline fly');
  assert.deepEqual([...tokens('Lunges Dumbbells Crunches')], ['lunge', 'dumbbell', 'crunch']);
});

test('common lifts in Hevy, Strong and Liftosaur spellings find their guide', () => {
  const cases = [
    ['Bench Press', 'Barbell', 'Bench Press: Barbell'], ['Bench Press (Barbell)', null, 'Bench Press: Barbell'],
    ['Squat', 'Barbell', 'Barbell Squat'], ['Deadlift', 'Barbell', 'Dead Lifts: Barbell'], ['Pull Up', null, 'Pull Ups'],
    ['Pull Up', 'Weighted', 'Pull Ups'], ['Incline Bench Press', 'Dumbbell', 'Bench Press: Dumbbell (Incline)'],
    ['Romanian Deadlift', 'Barbell', 'Romanian Dead Lift'], ['Hammer Curl', 'Dumbbell', 'Biceps Curl: Dumbbell (Hammer)'],
    ['Triceps Rope Pushdown', null, 'Triceps Pushdown: Cable (Rope)'], ['Reverse Lunge', 'Dumbbell', 'Lunges: Dumbbell (Rear)'],
    ['Lat Pulldown', 'Cable', 'Pull Down: Wide Bar (Wide Grip)'], ['Skullcrusher', 'Dumbbell', 'Triceps Extension: Dumbbell (Lying)'],
    ['Seated Overhead Press', 'Barbell', 'Seated Military Press'], ['Bench Press - Close Grip', 'Barbell', 'Bench Press: Barbell (Close Grip)'],
    ['Front Squat', null, 'Front Squat with Barbell'], ['Chin Up', null, 'Chin Ups'],
  ];
  for (const [name, equipment, expected] of cases) assert.equal(title(name, equipment), expected, `${name} | ${equipment}`);
});

test('a guide that adds a different variation, posture or implement is never shown', () => {
  for (const [name, equipment] of [
    ['Overhead Press', 'Barbell'], ['Overhead Press', 'Dumbbell'], ['Barbell Military Press', null], // Standing; the dataset only has seated presses.
    ['Kipping Pull Up', null], ['Ring Dips', null], ['Hip Thrust', 'Barbell'], ['Wall Ball', null],
    ['Air Bike', null], ['Running', null], ['Triceps Extension', 'Dumbbell'], ['Single Leg Standing Calf Raise', 'Dumbbell'],
    ['Warm Up', null], ['', null], ['Squat', 'Bodyweight'], ['Floor Press', 'Dumbbell'],
  ]) assert.equal(title(name, equipment), null, `${name} | ${equipment}`);
});

test('a barbell guide for a dumbbell lift is labelled as approximate', () => {
  const found = match('Romanian Deadlift', 'Dumbbell', data);
  assert.equal(found.exercise.title, 'Romanian Dead Lift');
  assert.equal(found.approximate, true);
  assert.match(found.note, /barbell/);
  assert.equal(match('Bench Press', 'Barbell', data).approximate, false);
});

test('the bundled data is plain text with only WebP drawings named by id', () => {
  assert.equal(data.license, 'CC BY-SA 4.0');
  assert.ok(data.exercises.length > 250);
  const text = JSON.stringify(data.exercises);
  assert.doesNotMatch(text, /[<>]|javascript:|https?:/i);
  for (const exercise of data.exercises) {
    assert.match(exercise.id, /^\d{4}$/);
    assert.ok(exercise.steps.every(step => typeof step === 'string' && step.length <= 500));
  }
  const dir = new URL('../exercise-guide/img/', import.meta.url);
  const files = readdirSync(dir);
  assert.ok(files.every(file => /^\d{4}-[12]\.webp$/.test(file)), 'only id-named WebP files');
  for (const file of files) {
    const bytes = readFileSync(new URL(file, dir));
    assert.equal(bytes.subarray(0, 4).toString() + bytes.subarray(8, 12).toString(), 'RIFFWEBP', file);
    assert.ok(statSync(new URL(file, dir)).size < 60000, file);
  }
  for (const exercise of data.exercises) for (let i = 1; i <= exercise.frames; i++) assert.ok(files.includes(`${exercise.id}-${i}.webp`), `${exercise.id}-${i}`);
});

// Width and height from a WebP header (lossy, lossless or extended).
function webpSize(bytes) {
  const chunk = bytes.subarray(12, 16).toString();
  if (chunk === 'VP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (chunk === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') { const bits = bytes.readUInt32LE(21); return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)]; }
  throw new Error(`Unknown WebP chunk ${chunk}`);
}

test('the two drawings of a guide line up, and full drawings are used where the dataset has them', () => {
  const dir = new URL('../exercise-guide/img/', import.meta.url);
  for (const exercise of data.exercises.filter(e => e.frames === 2)) {
    const [a, b] = [1, 2].map(i => webpSize(readFileSync(new URL(`${exercise.id}-${i}.webp`, dir))));
    const differ = Math.abs(a[0] / a[1] - b[0] / b[1]) >= 0.25;
    assert.equal(!!exercise.side, differ, `${exercise.id}: frames ${a} vs ${b} must cross-fade only when they line up`);
  }
  assert.ok(data.exercises.filter(e => e.side).length <= 30, 'most guides cross-fade');
  // Dead Lifts: Barbell — the per-exercise crop is landscape and cuts off the feet and plates.
  const [width, height] = webpSize(readFileSync(new URL('0099-1.webp', dir)));
  assert.ok(height > width, `0099 should be the full portrait drawing, got ${width}×${height}`);
});
