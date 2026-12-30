// A universal app carries its game data only once for both CPU architectures.
// The pack is a read-only ZIP with stored entries. The outer portable archive
// supplies compression. SectionReader supports the ranges used by FileServer.
package ui

import (
	"archive/zip"
	"crypto/sha256"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
)

type pack struct {
	*zip.Reader
	source  *os.File
	entries map[string]*zip.File
}
type entry struct {
	*io.SectionReader
	info fs.FileInfo
}

func (e entry) Stat() (fs.FileInfo, error) { return e.info, nil }
func (e entry) Close() error               { return nil }

func (p *pack) Open(name string) (fs.File, error) {
	file, ok := p.entries[name]
	if !ok {
		return p.Reader.Open(name)
	}
	offset, err := file.DataOffset()
	if err != nil {
		return nil, err
	}
	return entry{io.NewSectionReader(p.source, offset, int64(file.UncompressedSize64)), file.FileInfo()}, nil
}
func (p *pack) ReadFile(name string) ([]byte, error) {
	f, err := p.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(f)
}

func resources() *pack {
	bin, err := os.Executable()
	if err != nil {
		panic(err)
	}
	f, err := os.Open(filepath.Join(filepath.Dir(bin), "..", "Resources", "Campaign.pack"))
	if err != nil {
		panic(err)
	}
	h := sha256.New()
	n, err := io.Copy(h, f)
	if err != nil {
		panic(err)
	}
	if fmt.Sprintf("%x", h.Sum(nil)) != "EXPECTED_PACK_DIGEST" {
		panic("Unexpected campaign data")
	}
	r, err := zip.NewReader(f, n)
	if err != nil {
		panic(err)
	}
	entries := make(map[string]*zip.File, len(r.File))
	for _, s := range r.File {
		if !fs.ValidPath(s.Name) || !s.Mode().IsRegular() || s.Method != zip.Store || entries[s.Name] != nil {
			panic("Invalid campaign index")
		}
		entries[s.Name] = s
	}
	return &pack{r, f, entries}
}

var Files = resources()
