"""파일 내용을 읽지 않고 모든 항목의 크기를 센다. 링크와 junction은 거부한다."""
import json
import os
import stat
import sys


def storage_bytes(root):
    total = 0
    pending = [(os.path.abspath(root), None)]
    while pending:
        path, cached = pending.pop()
        try:
            info = cached if cached is not None else os.lstat(path)
            if stat.S_ISLNK(info.st_mode) or (
                getattr(info, 'st_file_attributes', 0)
                & getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0)
            ):
                raise RuntimeError('TEST_STORAGE_LINK: 시험 저장 링크는 따라가지 않습니다')
            if stat.S_ISDIR(info.st_mode):
                with os.scandir(path) as entries:
                    for entry in entries:
                        try:
                            # Windows의 디렉터리 열거 결과에 포함된 메타데이터를 사용한다.
                            pending.append((entry.path, entry.stat(follow_symlinks=False)))
                        except FileNotFoundError:
                            pass
            else:
                total += info.st_size
        except FileNotFoundError:
            pass
    return total


if __name__ == '__main__':
    if len(sys.argv) != 2 or not os.path.isabs(sys.argv[1]):
        raise ValueError('TEST_STORAGE_ARGUMENTS: 절대 경로 하나가 필요합니다')
    print(json.dumps({'format': 'enterprise-storage-bytes/1', 'root': sys.argv[1],
                      'bytes': storage_bytes(sys.argv[1])}))
