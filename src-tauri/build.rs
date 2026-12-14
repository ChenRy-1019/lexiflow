fn main() {
    // The icon is embedded into the executable's resources here. Without these
    // declarations cargo is free to reuse a cached build script result, and a
    // replaced icon silently keeps the old bitmap in the binary.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!("cargo:rerun-if-changed=icons/icon.png");
    println!("cargo:rerun-if-changed=icons/32x32.png");
    println!("cargo:rerun-if-changed=icons/128x128.png");

    tauri_build::build()
}
