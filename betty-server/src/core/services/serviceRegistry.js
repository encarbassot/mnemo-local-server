export class ServiceRegistry {
  constructor(adapters) {
    this.adapters = adapters;
  }

  async detectAll() {
    const checks = await Promise.all(this.adapters.map(async (adapter) => {
      try {
        const result = await adapter.detect();
        return {
          key: adapter.key,
          label: adapter.label,
          ...result,
        };
      } catch (error) {
        return {
          key: adapter.key,
          label: adapter.label,
          active: false,
          detail: error.message,
        };
      }
    }));

    return checks;
  }
}
