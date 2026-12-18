import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { generateAgentPackage } from './generate-studio-v3-agent.mjs';
import { checkAgentConformance } from './studio-v3-agent-conformance.mjs';
import { readReleaseState, assertReleaseReview } from './studio-v3-agent-review.mjs';
import { newProject } from '../studio-v3/model.js';
import { validateProject } from '../document-core/core/acceptance.js';
import { serializeStandalone } from '../document-core/core/project-model.js';

export async function buildStudioV3App({root,output,revision=process.env.GITHUB_SHA || 'local'}) {
  await checkAgentConformance(); // Broken examples or undeclared results/errors stop the build before publication.
  // Compare with the last successful publication; an unreviewed agent change stops publication (KNO-04).
  const state = readReleaseState(root);
  const generated = generateAgentPackage({root,output,revision,baseline:state.baseline,baselineIndex:state.baselineIndex});
  // The owner review is a separate gate: `npm run check:studio-v3-agent`, or this build with
  // STUDIO_V3_ENFORCE_RELEASE_REVIEW=1. By default a pending review is reported but does not stop the site build.
  if (process.env.STUDIO_V3_ENFORCE_RELEASE_REVIEW === '1') assertReleaseReview(generated,{root,state});
  else {
    try { assertReleaseReview(generated,{root,state}); }
    catch (error) { console.warn(`Studio v3 agent release review is NOT passing; the site build continues. Run npm run check:studio-v3-agent for the list.\n${String(error.message).split('\n')[0]}`); }
  }
  const {identity} = generated;
  await build({root,define:{__PRINTFORM_V3_AGENT_IDENTITY__:JSON.stringify(identity)},base:'./',configFile:false,logLevel:'warn',worker:{rollupOptions:{output:{entryFileNames:'chunks/[name]-[hash].js'}}},build:{target:'es2022',emptyOutDir:false,outDir:path.resolve(output,'studio-v3'),lib:{entry:path.resolve(root,'studio-v3/app.js'),formats:['es'],fileName:()=> 'app.js'},rollupOptions:{output:{chunkFileNames:'chunks/[name]-[hash].js'}},minify:true,sourcemap:false}});
  return identity;
}

export async function buildStudioV3({root,output,revision=process.env.GITHUB_SHA || 'local'}) {
  await buildStudioV3App({root,output,revision});
  // The diagnostic page is a separate, self-contained bundle: its imports reach files outside studio-v3.
  await build({root,base:'./',configFile:false,logLevel:'warn',build:{target:'es2022',emptyOutDir:false,outDir:path.resolve(output,'studio-v3'),lib:{entry:path.resolve(root,'studio-v3/gateway-probe-page.js'),formats:['es'],fileName:()=> 'gateway-probe-page.js'},minify:true,sourcemap:false}});
  const directory = path.resolve(output,'studio-v3/samples');
  fs.mkdirSync(directory,{recursive:true});
  const sources = {
    documentRuntime:fs.readFileSync(path.resolve(root,'dist/printform-document.js'),'utf8'),
    printform:fs.readFileSync(path.resolve(root,'dist/printform.js'),'utf8'),runtimeVersion:'2.0.0'
  };
  for (const type of ['invoice','purchase','delivery']) {
    const project = newProject(type);
    project.manifest.documentId = `v3-${type}-sample`;
    const report = validateProject(project);
    if (!report.valid) throw new Error(`Invalid v3 ${type} sample: ${JSON.stringify(report.errors)}`);
    const html = await serializeStandalone(project,sources,report,{networkDisabled:true});
    fs.writeFileSync(path.resolve(directory,`${type}.html`),html);
  }
}
