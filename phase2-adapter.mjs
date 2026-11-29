// Phase Two entry point. Base gameplay uses the incremental native driver.
// Portable document and owner components are still being integrated into a
// complete native import. Unsupported checkpoints fail explicitly meanwhile.
export { createEngineSession as createSession } from './js/phase2_session.js';

export async function importLivesnap() {
    throw new Error('Native Livesnap import is not implemented');
}
