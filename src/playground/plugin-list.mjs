import { decoder } from './project.mjs';

// The web and engine parts of the plugins of a project, which the player loads through the request
// `plugins` of the editor contract before it runs the project, in the order of `haylen.json` with
// every plugin after the plugins it depends on. The files under the folder of each web module
// travel with the preview, so a module imports the modules of its folder by relative paths.
export class PluginList {
  static scriptType = 'web.script';
  static editorType = 'web.editorModule';
  static binariesFile = 'haylen-engine-part.json';

  // `engineParts` tells whether the playground has the player that loads engine parts.
  static describe(files, { engineParts }) {
    const app = PluginList.readJson(files, 'haylen.json');
    const entries = Object.entries(app.plugins ?? {});
    const manifests = new Map();
    for (const [id, entry] of entries) {
      const file = `plugins/${id}/plugin.json`;
      if (!files.has(file))
        throw new Error(
          `The plugin "${id}" that haylen.json lists has no ${file}. Add the plugin folder to the project.`,
        );
      manifests.set(id, { entry, manifest: PluginList.readJson(files, file) });
    }

    const plugins = [];
    const pluginFiles = new Map();
    const warnings = [];
    for (const id of PluginList.loadOrder(manifests)) {
      const { entry, manifest } = manifests.get(id);
      if (!PluginList.appliesToWeb(manifest.platforms)) {
        warnings.push(`The plugin "${id}" does not run on the web, so the preview runs without it.`);
        continue;
      }

      const parts = manifest.parts ?? {};
      const engine = PluginList.enginePart(id, parts.engine, files, engineParts);
      warnings.push(...engine.warnings);
      if (engine.module) pluginFiles.set(engine.module, files.get(engine.module));
      for (const contribution of manifest.contributions ?? [])
        if (
          contribution.type?.startsWith('web.') &&
          contribution.type !== PluginList.scriptType &&
          PluginList.appliesToWeb(contribution.platforms)
        )
          warnings.push(
            contribution.type === PluginList.editorType
              ? `The plugin "${id}" extends the editor, which the playground does not offer. Its other parts run without it.`
              : `The plugin "${id}" adds "${contribution.type}" to a website, which the playground does not build.`,
          );

      const plugin = {
        id,
        parameters: PluginList.parameters(manifest, entry),
        scripts: [],
        userActivation: [],
        ...(engine.module ? { engineModule: engine.module } : {}),
      };
      const web = parts.web;
      if (!web || !PluginList.appliesToWeb(web.platforms)) {
        if (engine.module) plugins.push(plugin);
        continue;
      }
      const module = `plugins/${id}/${web.module}`;
      if (!files.has(module))
        throw new Error(
          `The plugin "${id}" names its web module ${web.module}, which ${module} does not hold.`,
        );
      // A module in a folder of its own imports the files of that folder, and a module at the top
      // of the plugin folder travels alone.
      const folder = web.module.includes('/') ? module.slice(0, module.lastIndexOf('/') + 1) : null;
      for (const [path, bytes] of files)
        if (path === module || (folder && path.startsWith(folder))) pluginFiles.set(path, bytes);

      plugins.push({
        ...plugin,
        module,
        scripts: PluginList.scripts(id, manifest, files, pluginFiles),
        userActivation: web.userActivation ?? [],
      });
    }
    return { plugins, files: pluginFiles, warnings };
  }

  // The side module of the engine part of a plugin for the web, which `haylen plugin package`
  // builds, or the warnings that tell why the preview runs without it.
  static enginePart(id, part, files, supported) {
    if (!part || !PluginList.appliesToWeb(part.platforms)) return { warnings: [] };
    const without = (reason) => ({
      warnings: [`The plugin "${id}" has an engine part, ${reason} Its other parts run without it.`],
    });
    if (!part.prebuilt)
      return without(
        'which the playground cannot compile. Build it with "haylen plugin package --target web" and import the packaged plugin.',
      );
    if (!supported) return without('which this version of the playground does not load.');
    if (!part.entry) return without('which starts before any project, so the playground does not load it.');

    const folder = `plugins/${id}/${part.prebuilt.replace(/\/+$/, '')}`;
    const list = `${folder}/${PluginList.binariesFile}`;
    if (!files.has(list))
      return without(`and ${list} is missing. Package the plugin again with "haylen plugin package".`);
    const slice = PluginList.readJson(files, list).slices?.find(
      ({ system, kind }) => system === 'web' && kind === 'shared',
    );
    const module = `${folder}/${slice?.file}`;
    if (!slice || !files.has(module))
      return without(
        'which holds no side module for the web. Package it with "haylen plugin package --target web".',
      );
    return { module, warnings: [] };
  }

  // The classic scripts of the SDKs that the plugin names: an address with the hash of its
  // content, or a file of the plugin folder, which travels with the preview.
  static scripts(id, manifest, files, pluginFiles) {
    const scripts = [];
    for (const item of manifest.contributions ?? []) {
      if (item.type !== PluginList.scriptType || !PluginList.appliesToWeb(item.platforms)) continue;
      if (!item.file) {
        scripts.push({ src: item.src, integrity: item.integrity });
        continue;
      }
      const file = `plugins/${id}/${item.file}`;
      if (!files.has(file))
        throw new Error(`The plugin "${id}" names the script ${item.file}, which ${file} does not hold.`);
      pluginFiles.set(file, files.get(file));
      scripts.push({ file });
    }
    return scripts;
  }

  static readJson(files, path) {
    try {
      return JSON.parse(decoder.decode(files.get(path)));
    } catch (error) {
      throw new Error(`Fix ${path} before you press Play: ${error.message}`);
    }
  }

  static appliesToWeb(platforms) {
    return !Array.isArray(platforms) || platforms.includes('web');
  }

  // The defaults of the parameters that apply to the web, replaced by the values of `haylen.json`.
  static parameters(manifest, entry) {
    const values = {};
    for (const [name, parameter] of Object.entries(manifest.parameters ?? {}))
      if (PluginList.appliesToWeb(parameter.platforms) && parameter.default !== undefined)
        values[name] = parameter.default;
    return { ...values, ...(entry.parameters ?? {}) };
  }

  // The order of `haylen.json`, where a plugin waits for the listed plugins it depends on.
  static loadOrder(manifests) {
    const order = [];
    const visiting = new Set();
    const visit = (id) => {
      if (order.includes(id)) return;
      if (visiting.has(id))
        throw new Error(
          `The plugins "${[...visiting].join('", "')}" depend on each other. Remove the cycle.`,
        );
      visiting.add(id);
      for (const dependency of Object.keys(manifests.get(id).manifest.dependencies ?? {}))
        if (manifests.has(dependency)) visit(dependency);
      visiting.delete(id);
      order.push(id);
    };
    for (const id of manifests.keys()) visit(id);
    return order;
  }
}
