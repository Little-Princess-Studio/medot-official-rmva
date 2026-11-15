# Rebuilding the RMVA package

The source archive contains the editor plugin, the Rust serialization process,
and the runtime preparation script. Native libraries and the RGSS-Godot source
checkout are external build inputs.

Use a Medot editor checkout with its pinned `mruby-for-dotnet` and
`mruby-marshal-c` submodules initialized. On macOS/Linux run the editor's
`scripts/build-mruby.sh` and copy the resulting library into this package's
`backend/libs`. Windows requires the existing split `libmruby_x64.dll` and
`libmruby_marshal_c_ext_x64.dll` there. These libraries are not fabricated by
the package builder.

Initialize the RGSS-Godot source at the revision in `runtime/source-lock.json`.
In the normal RMVA repository it is the `vendor/rgss-godot` submodule. In an
extracted source tree, supply its local checkout and the recorded revision:

```sh
node runtime/build-managed-runtime.mjs --source vendor/rgss-godot --pin 95954f5bf9ef413729494e3b2efbbdafdc300a00
cargo build --manifest-path backend/Cargo.toml --bin medot-template-rmva
```

The runtime build requires the matching .NET SDK and Godot .NET assemblies.
It refuses modified or mismatched RGSS-Godot sources. Source acquisition is an
explicit developer action; importing a bundle does not fetch or execute it.

Stage the executable and native libraries in a flat `native` directory before
calling the editor's `template:pack` command. The Cargo output directory also
contains build subdirectories and cannot be passed as that directory directly.
The package prepare hook rebuilds the runtime and reads `runtime/source-lock.json`
for the default checkout's revision. Extracted trees can use an ordinary clean
checkout at `vendor/rgss-godot`; a parent git index is not required. Keep that
source revision and the generated runtime together. When updating the runtime
source in the RMVA repository, update its gitlink and source lock together.
