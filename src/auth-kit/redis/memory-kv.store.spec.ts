import { MemoryKvStore } from './memory-kv.store';

describe('MemoryKvStore', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-04T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sets, gets, and expires string keys', async () => {
    const store = new MemoryKvStore('test:');
    await store.set('foo', 'bar', 10);
    expect(await store.get('foo')).toBe('bar');

    jest.advanceTimersByTime(10_000);
    expect(await store.get('foo')).toBeNull();
  });

  it('increments counters and preserves TTL window', async () => {
    const store = new MemoryKvStore('test:');
    expect(await store.incr('tries', 60)).toBe(1);
    expect(await store.incr('tries', 60)).toBe(2);

    jest.advanceTimersByTime(60_000);
    expect(await store.incr('tries', 60)).toBe(1);
  });

  it('supports hash operations with TTL', async () => {
    const store = new MemoryKvStore('test:');
    await store.hset('otp:1', { hash: 'abc', attempts: '0' }, 30);
    expect(await store.hgetall('otp:1')).toEqual({ hash: 'abc', attempts: '0' });

    jest.advanceTimersByTime(30_000);
    expect(await store.hgetall('otp:1')).toEqual({});
  });

  it('supports set operations and ping', async () => {
    const store = new MemoryKvStore('test:');
    await store.sadd('sess:1', 's1', 60);
    await store.sadd('sess:1', 's2', 60);
    expect(await store.smembers('sess:1')).toEqual(['s1', 's2']);

    await store.srem('sess:1', 's1');
    expect(await store.smembers('sess:1')).toEqual(['s2']);
    expect(await store.ping()).toBe(true);
  });
});
