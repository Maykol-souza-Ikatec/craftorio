// The public page's item order by dependency (docs/work/CONVENTIONS.md `depends_on:`): an item comes
// after the items it builds on when they are in the same group (in progress, planned, shipped). Loaded
// by the pages before reader.js (window.SdlcOrder) and required by test/site-order.test.js.
//
//   dependsOn(value)               the folder names of a `depends_on:` value (a string or a list), [] when empty
//   orderByDeps(items, groupOf)    items in the same order, each moved after its same-group dependencies;
//                                  a dependency on a missing folder and a cycle are ignored
//   sortByDate(items)              #182 a new array, newest first by the folder's creation day
//                                  (`date`, else the YYYY-MM-DD- the name starts with); undated last
//   datedId(names, name)           #182 the dated folder an old undated item name reads, else null
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SdlcOrder = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function dependsOn(value) {
    var list = Array.isArray(value) ? value : String(value || '').split(/[,\s]+/);
    return list.map(function (v) { return String(v).trim(); }).filter(function (v) { return /^[a-z0-9][a-z0-9._-]*$/i.test(v); });
  }
  // a stable topological order: walk the items as they are, placing an item's dependencies first
  function orderByDeps(items, groupOf) {
    var byName = {}, placed = {}, visiting = {}, out = [];
    items.forEach(function (it) { byName[it.name] = it; });
    function visit(it) {
      if (placed[it.name] || visiting[it.name]) return;   // done, or a cycle: that edge is ignored
      visiting[it.name] = true;
      (it.deps || []).forEach(function (d) {
        var dep = byName[d];
        if (dep && dep !== it && groupOf(dep) === groupOf(it)) visit(dep);
      });
      visiting[it.name] = false;
      placed[it.name] = true;
      out.push(it);
    }
    items.forEach(visit);
    return out;
  }
  // #182 the creation day an item's folder starts with (YYYY-MM-DD-<name>), '' when undated
  var DATED = /^(\d{4}-\d{2}-\d{2})-/;
  function dateOf(it) {
    var m = DATED.exec(String((it && (it.date ? it.date + '-' : it.name)) || ''));
    return m ? m[1] : '';
  }
  // the dated folder an old undated link names (the newest of that name), null when the name is a folder,
  // dated or has none; the browser's copy of DocModel.pickItem (packages/shared/doc-model.js)
  function datedId(names, name) {
    if (names.indexOf(name) >= 0 || DATED.test(name)) return null;
    var found = names.filter(function (n) { return DATED.test(n) && n.replace(DATED, '') === name; }).sort();
    return found.length ? found[found.length - 1] : null;
  }
  // a new array, newest first; same day (or undated, last) keeps the given order
  function sortByDate(items) {
    return items.map(function (it, i) { return { it: it, i: i, d: dateOf(it) }; })
      .sort(function (a, b) { return a.d === b.d ? a.i - b.i : (a.d < b.d ? 1 : -1); })
      .map(function (e) { return e.it; });
  }
  return { datedId: datedId, dependsOn: dependsOn, orderByDeps: orderByDeps, sortByDate: sortByDate };
});
