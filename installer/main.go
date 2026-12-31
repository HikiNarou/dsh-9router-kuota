// Windows installer: keep the local tarball available to DSH for subsequent installs.
package main

import (
	"bytes"
	_ "embed"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"syscall"
)

//go:embed package.tgz
var bundle []byte

var version string

func install() error {
	local, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	desktop := flag.String("desktop", filepath.Join(local, "Programs", "DeepSeek Harness"), "Direktori instalasi DSH Desktop")
	profile := flag.String("profile", "desktop", "Profil DSH tujuan")
	flag.Parse()
	if flag.NArg() != 0 || !regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$`).MatchString(*profile) {
		return fmt.Errorf("argumen atau nama profil tidak valid; lihat -help")
	}
	cli := filepath.Join(*desktop, "resources", "runtime", "cli", "bin")
	if _, err := os.Stat(filepath.Join(cli, "dsh.cmd")); err != nil {
		return fmt.Errorf("CLI DSH Desktop tidak ditemukan. Gunakan -desktop atau pasang berkas .tgz lewat Plugins: %w", err)
	}
	dir := filepath.Join(local, "DSH-9Router-Kuota", "packages")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	pkg := filepath.Join(dir, "dsh-9router-kuota-"+version+".tgz")
	file, err := os.OpenFile(pkg, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if os.IsExist(err) {
		old, readErr := os.ReadFile(pkg)
		if readErr != nil || !bytes.Equal(old, bundle) {
			return fmt.Errorf("berkas berbeda atau tidak terbaca, tidak ditimpa: %s", pkg)
		}
	} else if err != nil {
		return err
	} else {
		_, err = file.Write(bundle)
		closeErr := file.Close()
		if err != nil || closeErr != nil {
			os.Remove(pkg)
			return fmt.Errorf("gagal menulis paket %s", pkg)
		}
	}
	fmt.Printf("Paket: %s\nProfil DSH: %s\n", pkg, *profile)
	// Keep paths out of cmd.exe syntax and use only the Desktop-supplied launcher.
	cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "cmd.exe"))
	cmd.Dir = cli
	cmd.Env = append(os.Environ(), "R9_PACKAGE="+filepath.ToSlash(pkg), "R9_PROFILE="+*profile)
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `cmd.exe /d /v:off /c .\dsh.cmd plugin --profile %R9_PROFILE% add "%R9_PACKAGE%" --ignore-scripts`}
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd.Run()
}

func main() {
	err := install()
	if err != nil {
		fmt.Fprintln(os.Stderr, "Pemasangan gagal:", err)
	} else {
		fmt.Println("Paket terpasang. Buka kembali DSH, cek Plugins > 9Router, lalu buka 9R di sesi.")
	}
	if len(os.Args) == 1 {
		fmt.Println("Tekan Enter untuk menutup.")
		fmt.Scanln()
	}
	if err != nil {
		os.Exit(1)
	}
}
