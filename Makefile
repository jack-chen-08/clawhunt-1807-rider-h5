# 1807 求职者端：H5 + 微信小程序 —— 一条命令起环境
# PY 可覆盖：make dev PY=/path/to/python（需已装 mocks/requirements.txt）

PY ?= python3
H5  = h5
MINI = mini

.PHONY: help dev mock h5 unit e2e e2e-docker contract mini-test weapp evidence clean

help:
	@echo "make dev        起 mock(:8001) + H5(:5173)，Ctrl-C 一起停"
	@echo "make unit       跑 Vitest 单元测试（H5，走 shared 实现）"
	@echo "make e2e        跑 Playwright 端到端（自己拉起 mock 与 H5）"
	@echo "make e2e-docker 打容器版（先 docker compose up -d --build）"
	@echo "make contract   跑契约测试，核对接口契约 v1 的字段与枚举"
	@echo "make mini-test  跑小程序侧 vitest"
	@echo "make weapp      构建微信小程序（产物在 mini/dist）"
	@echo "make evidence   单测 + e2e + 契约 + 小程序构建的原始输出落到 evidence/"
	@echo "make clean      清掉构建产物与追踪文件"

# 两个进程一起前台跑，Ctrl-C 一起停。mock 必须先于 H5 就绪，
# 但 H5 首屏不依赖 mock，所以不用等，playwright 那边有 webServer 做健康检查。
dev:
	@echo "-> mock http://127.0.0.1:8001  H5 http://127.0.0.1:5173"
	@trap 'kill 0' INT TERM EXIT; \
	  $(PY) -m uvicorn mocks.app:app --port 8001 --log-level info & \
	  ( cd $(H5) && npx vite --port 5173 --host 127.0.0.1 ) & \
	  wait

mock:
	$(PY) -m uvicorn mocks.app:app --port 8001 --log-level info

h5:
	cd $(H5) && npx vite --port 5173 --host 127.0.0.1

unit:
	cd $(H5) && npm run unit

e2e:
	cd $(H5) && PY=$(PY) npx playwright test --reporter=line

contract:
	$(PY) -m pytest mocks/tests -q

# 打容器版：先 docker compose up -d --build，再 make e2e-docker
e2e-docker:
	cd $(H5) && E2E_BASE_URL=http://127.0.0.1:4173 npx playwright test --reporter=line

mini-test:
	cd $(MINI) && npx vitest run

# 微信小程序包，产物 mini/dist；project.config.json 的 miniprogramRoot 指向它
weapp:
	cd $(MINI) && npx taro build --type weapp

# 交付时要贴原始输出的就是这几个文件
evidence:
	@mkdir -p evidence
	@cd $(H5) && npm run unit > ../evidence/unit_output.txt 2>&1; echo "unit exit=$$?" >> ../evidence/unit_output.txt
	@cd $(H5) && npx playwright test --reporter=line > ../evidence/e2e_output.txt 2>&1; echo "e2e exit=$$?" >> ../evidence/e2e_output.txt
	@$(PY) -m pytest mocks/tests -q > evidence/contract_output.txt 2>&1; echo "contract exit=$$?" >> evidence/contract_output.txt
	@cd $(MINI) && npx vitest run > ../evidence/miniapp_tests.txt 2>&1; echo "mini-test exit=$$?" >> ../evidence/miniapp_tests.txt
	@echo "-> evidence/unit_output.txt  e2e_output.txt  contract_output.txt  miniapp_tests.txt"
	@tail -3 evidence/unit_output.txt; tail -2 evidence/e2e_output.txt; tail -2 evidence/contract_output.txt

clean:
	rm -rf $(H5)/dist $(H5)/test-results $(MINI)/dist evidence/traces
