import json
import random
import time
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, set_seed
from peft import LoraConfig, get_peft_model
from evaluate import read_rows, score

if not torch.cuda.is_available():
    raise RuntimeError("Seleccioná una GPU en Entorno de ejecución")
set_seed(42)
name = "Qwen/Qwen3-0.6B"
tok = AutoTokenizer.from_pretrained(name)
tok.padding_side = "left"
model = AutoModelForCausalLM.from_pretrained(name, torch_dtype=torch.float16).cuda()
print("Revisión", model.config._commit_hash)
train, val, test = [read_rows(f"{s}.jsonl") for s in ("train", "validation", "test")]


def prompt(row):
    return tok.apply_chat_template(row["messages"][:-1], tokenize=True,
                                   add_generation_prompt=True, enable_thinking=False)


def chunks(rows, size):
    for i in range(0, len(rows), size):
        yield rows[i:i+size]


@torch.inference_mode()
def predict(label):
    model.eval()
    outputs = []
    for batch in chunks(test, 8):
        inputs = tok.pad({"input_ids": [prompt(r) for r in batch]},
                         return_tensors="pt").to("cuda")
        torch.cuda.synchronize()
        start = time.perf_counter()
        ids = model.generate(**inputs, do_sample=False, max_new_tokens=128,
                             pad_token_id=tok.pad_token_id)
        torch.cuda.synchronize()
        ms = (time.perf_counter()-start)*1000/len(batch)
        for r, seq in zip(batch, ids[:, inputs.input_ids.shape[1]:]):
            outputs.append(dict(id=r["id"], raw=tok.decode(seq, skip_special_tokens=True), ms=ms))
    with open(label+".jsonl", "w") as f:
        for out in outputs:
            print(json.dumps(out, ensure_ascii=False), file=f)
    score(test, outputs)


def encode(row):
    prefix = prompt(row)
    reply = tok.encode(row["messages"][-1]["content"], add_special_tokens=False) + [tok.eos_token_id]
    assert len(prefix)+len(reply) <= 512 and len(reply) <= 128, row["id"]
    return prefix+reply, [-100]*len(prefix)+reply


def loss(batch):
    length = max(len(x) for x, _ in batch)
    def pad(i, fill):
        return torch.tensor([r[i]+[fill]*(length-len(r[i])) for r in batch], device="cuda")
    ids = pad(0, tok.pad_token_id)
    with torch.autocast("cuda", dtype=torch.float16):
        return model(input_ids=ids, attention_mask=ids.ne(tok.pad_token_id),
                     labels=pad(1, -100), use_cache=False).loss


train = list(map(encode, train))
val = list(map(encode, val))
predict("base")
model = get_peft_model(model, LoraConfig(task_type="CAUSAL_LM", r=16, lora_alpha=32,
                       target_modules=["q_proj", "v_proj", "k_proj", "o_proj"]))
model.print_trainable_parameters()
optimizer = torch.optim.AdamW((p for p in model.parameters() if p.requires_grad), lr=1e-4)
scaler = torch.amp.GradScaler("cuda")
best = float("inf")
for epoch in range(3):
    random.shuffle(train)
    model.train()
    for batch in chunks(train, 4):
        optimizer.zero_grad()
        scaler.scale(loss(batch)).backward()
        scaler.unscale_(optimizer)
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.)
        scaler.step(optimizer)
        scaler.update()
    model.eval()
    with torch.no_grad():
        value = sum(loss(b).item()*len(b) for b in chunks(val, 4))/len(val)
    print("Época", epoch+1, "pérdida de validación", value)
    if value < best:
        best = value
        model.save_pretrained("adapter")
        tok.save_pretrained("adapter")

if best == float("inf"):
    raise RuntimeError("Validación fallida")
model.load_adapter("adapter", adapter_name="best")
model.set_adapter("best")
predict("mini")
