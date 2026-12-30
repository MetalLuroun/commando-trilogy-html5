// The extractor consumes only the verified personal movie. No room code
// or multiplayer recipes are involved in generating these two menus.
package game

import (
	"bytes"
	"compress/zlib"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"sync"
)

const Limit = 50 << 20

var BadFile = errors.New("unexpected input for menu")
var BadPlan = errors.New("invalid UI resource")

type Library struct {
	sync.Mutex
	raw, pictures, art []byte
}

func (l *Library) ReadFile(path string) error {
	b, e := os.ReadFile(path)
	if e != nil {
		return e
	}
	if fmt.Sprintf("%x", sha256.Sum256(b)) != "950b93a7a65f839ef3afc2c5d0197938bc7c7184224dcabede7807ed2d9f4351" {
		return BadFile
	}
	l.raw = b
	return nil
}
func unzip(b []byte, n int64) ([]byte, error) {
	r, e := zlib.NewReader(bytes.NewReader(b))
	if e != nil {
		return nil, e
	}
	defer r.Close()
	data, e := io.ReadAll(io.LimitReader(r, n+1))
	if e != nil || int64(len(data)) > n {
		return nil, BadPlan
	}
	return data, nil
}
