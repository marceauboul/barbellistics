export const chartStub = `
  window.Chart = class Chart {
    static defaults = { plugins: { legend: {} }, borderColor: '', scale: { grid: {}, border: {} } };
    static register() {}
    constructor(canvas, config) {
      this.canvas = canvas;
      this.config = config;
      this.data = config.data || {};
      this.options = config.options || {};
    }
    update() {}
    destroy() {}
    resize() {}
    toBase64Image() { return ''; }
  };
`;

export const supabaseStub = `
  (() => {
    const session = {
      access_token: 'playwright-token',
      user: { id: 'playwright-user', email: 'ui-test@example.com' }
    };
    function resultFor(table) {
      if (table === 'user_preferences') return { onboarding_complete: true };
      if (table === 'subscriptions') return null;
      return [];
    }
    function query(table) {
      const builder = {
        select() { return this; },
        eq() { return this; },
        gte() { return this; },
        lt() { return this; },
        order() { return this; },
        range() { return this; },
        update() { return this; },
        delete() { return this; },
        upsert() { return Promise.resolve({ data: null, error: null }); },
        single() { return Promise.resolve({ data: resultFor(table), error: null }); },
        maybeSingle() { return Promise.resolve({ data: resultFor(table), error: null }); },
        then(resolve) { return Promise.resolve({ data: resultFor(table), error: null }).then(resolve); },
        catch() { return Promise.resolve({ data: resultFor(table), error: null }); }
      };
      return builder;
    }
    window.supabase = {
      createClient() {
        return {
          auth: {
            getSession: () => Promise.resolve({ data: { session }, error: null }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
            signOut: () => Promise.resolve({ error: null }),
            updateUser: () => Promise.resolve({ data: {}, error: null })
          },
          from: query,
          functions: {
            invoke: () => Promise.resolve({ data: {}, error: null })
          }
        };
      }
    };
  })();
`;
