CC      = gcc
CFLAGS  = -std=c11 -D_GNU_SOURCE -Wall -Wextra -g
SAN     = -fsanitize=address,undefined

# Ma nguon nam trong src/
VPATH   = src

all: server client test_frame

server: server.c conn.c stream.c frame.c
	$(CC) $(CFLAGS) -o $@ $^

client: client.c stream.c frame.c
	$(CC) $(CFLAGS) -o $@ $^

test_frame: test/test_frame.c frame.c
	$(CC) $(CFLAGS) $(SAN) -o $@ $^

# Bản có AddressSanitizer để bắt lỗi bộ nhớ khi chạy kiểm thử
asan: CFLAGS += $(SAN)
asan: clean server client

test: test_frame server
	./test_frame
	python3 src/test/test_server.py ./server

clean:
	rm -f server client test_frame

.PHONY: all asan test clean
