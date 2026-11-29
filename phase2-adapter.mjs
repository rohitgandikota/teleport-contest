// Phase Two entry point. Base gameplay uses the incremental native driver.
// Export captures installed native state. Fresh import is still being integrated.
export { createEngineSession as createSession } from './js/phase2_session.js';

export async function importLivesnap() {
    throw new Error('Native Livesnap import is not implemented');
}
