package main

import (
	"fmt"
	"sync"
	"sync/atomic"
	"time"
)

type snapshot struct {
	version int
	title   string
}

func runForcedRace(perCallerLock bool) {
	var remaining atomic.Int32
	remaining.Store(1)
	var accepted atomic.Int32
	var bothRead sync.WaitGroup
	bothRead.Add(2)
	release := make(chan struct{})
	var wg sync.WaitGroup
	wg.Add(2)

	for i := 0; i < 2; i++ {
		go func() {
			defer wg.Done()
			var callerLock sync.Mutex
			callerLock.Lock()
			defer callerLock.Unlock()
			observed := remaining.Load()
			bothRead.Done()
			<-release
			if observed > 0 {
				remaining.Store(observed - 1)
				accepted.Add(1)
			}
		}()
	}
	bothRead.Wait()
	close(release)
	wg.Wait()
	label := "atomic check-then-act"
	if perCallerLock {
		label = "per-caller-lock negative control"
	}
	fmt.Printf("%s: accepted=%d remaining=%d\n", label, accepted.Load(), remaining.Load())
	if accepted.Load() != 2 || remaining.Load() != 0 {
		panic("forced interleaving did not reproduce the expected outcome")
	}
}

func runSharedLock() {
	remaining := 1
	accepted := 0
	var mu sync.Mutex
	var wg sync.WaitGroup
	wg.Add(2)
	for i := 0; i < 2; i++ {
		go func() {
			defer wg.Done()
			mu.Lock()
			defer mu.Unlock()
			if remaining > 0 {
				remaining--
				accepted++
			}
		}()
	}
	wg.Wait()
	fmt.Printf("shared-lock control: accepted=%d remaining=%d\n", accepted, remaining)
	if accepted != 1 || remaining != 0 {
		panic("shared lock failed to protect the invariant")
	}
}

func runPublication() {
	var published atomic.Pointer[snapshot]
	errCh := make(chan error, 1)
	go func() {
		deadline := time.Now().Add(2 * time.Second)
		for {
			val := published.Load()
			if val != nil {
				if val.version != 8 || val.title != "ready" {
					errCh <- fmt.Errorf("incomplete snapshot")
					return
				}
				fmt.Printf("atomic-reference publication: version=%d title=%s\n", val.version, val.title)
				errCh <- nil
				return
			}
			if time.Now().After(deadline) {
				errCh <- fmt.Errorf("publication deadline expired")
				return
			}
			time.Sleep(100 * time.Microsecond)
		}
	}()
	published.Store(&snapshot{version: 8, title: "ready"})
	if err := <-errCh; err != nil {
		panic(err)
	}
}

func main() {
	runForcedRace(false)
	runForcedRace(true)
	runSharedLock()
	runPublication()
}
