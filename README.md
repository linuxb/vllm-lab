# vLLM Lab

个人的 vLLM 源码学习实验室。每个子目录是一个独立的小实验（lab），
直接调用上一层 vLLM 源码树（`../`）里以 editable 方式安装的 `vllm`。

> 本仓库独立于 `vllm-project/vllm`，只放在 vLLM 源码目录里方便联动调试；
> vLLM 仓库通过 `.git/info/exclude` 在本地忽略了 `lab/`，不会被提交到上游。

## 运行方式

在 vLLM 根目录使用它的虚拟环境：

```bash
cd ..
.venv/bin/python lab/<lab-name>/main.py
```

## Lab 列表

| 编号 | 主题 | 说明 |
| ---- | ---- | ---- |
|      |      |      |
