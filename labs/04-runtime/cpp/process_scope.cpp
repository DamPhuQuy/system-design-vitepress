#include <sys/wait.h>
#include <unistd.h>
#include <iostream>
#include <stdexcept>

static int process_value = 1;

int main() {
    int fds[2];
    if (::pipe(fds) != 0) throw std::runtime_error("pipe failed");
    pid_t pid = ::fork();
    if (pid < 0) throw std::runtime_error("fork failed");
    if (pid == 0) {
        ::close(fds[0]);
        process_value = 0;
        if (::write(fds[1], &process_value, sizeof(process_value)) != sizeof(process_value)) {
            _exit(2);
        }
        ::close(fds[1]);
        _exit(0);
    }
    ::close(fds[1]);
    int child_value = -1;
    if (::read(fds[0], &child_value, sizeof(child_value)) != sizeof(child_value)) {
        throw std::runtime_error("read failed");
    }
    ::close(fds[0]);
    int status = 0;
    if (::waitpid(pid, &status, 0) < 0 || !WIFEXITED(status) || WEXITSTATUS(status) != 0) {
        throw std::runtime_error("child exited abnormally");
    }
    if (process_value != 1 || child_value != 0) {
        throw std::runtime_error("unexpected process-state result");
    }
    std::cout << "parent private value=" << process_value
              << "; child reported value=" << child_value << " via pipe\n";
    return 0;
}
