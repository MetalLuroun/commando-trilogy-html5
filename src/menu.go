// Offline, build-only exporter. The launcher embeds only the two JSON outputs.
package main

import (
	"c2duo/internal/game"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

func checked(err error) {
	if err != nil {
		panic(err)
	}
}

func main() {
	if len(os.Args) != 3 {
		panic("expected a private source and a new output directory")
	}
	var lib game.Library
	checked(lib.ReadFile(os.Args[1]))
	for _, step := range []struct {
		name string
		get  func() ([]byte, error)
	}{{"sheet.json", lib.Art}, {"armory.json", lib.Armory}} {
		data, err := step.get()
		checked(err)
		if !json.Valid(data) {
			panic(step.name)
		}
		out, err := os.OpenFile(filepath.Join(os.Args[2], step.name), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		checked(err)
		_, err = out.Write(data)
		checked(err)
		checked(out.Close())
		fmt.Println(step.name, len(data))
	}
}
