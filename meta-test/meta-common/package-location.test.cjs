const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'../..'),commonDir=path.join(root,'meta-common');

test('shared helpers can be loaded from the meta-common directory',()=>{
    assert.doesNotThrow(()=>require.resolve(commonDir));
    assert.equal(require(commonDir),require('../../meta-common/protocol.cjs'));
});

for(const component of ['est-gui','est-server'])test(`${component} resolves its shared dependency and lockfile to meta-common`,()=>{
    const project=path.join(root,component),manifest=require(path.join(project,'package.json'));
    const dependency=manifest.dependencies['@effectstreamer/meta-common'];
    assert.equal(dependency,'file:../meta-common');
    assert.equal(require(path.resolve(project,dependency.slice('file:'.length))),require(commonDir));
    const lock=require(path.join(project,'package-lock.json'));
    assert.equal(lock.packages[''].dependencies['@effectstreamer/meta-common'],dependency);
    const link=lock.packages['node_modules/@effectstreamer/meta-common'];
    assert.equal(link.link,true);
    assert.equal(path.resolve(project,link.resolved),commonDir);
    assert.ok(lock.packages['../meta-common']);
});
