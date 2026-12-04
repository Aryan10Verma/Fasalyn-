import torch, timm, json, numpy as np, onnx, onnxruntime as ort, io, os
import pyarrow.parquet as pq
from PIL import Image
from onnxruntime.quantization import quantize_dynamic, QuantType
OUT='../v3/models/'; IMG='../v3/public/img/leaf/'; os.makedirs(IMG,exist_ok=True)
names=[l.strip() for l in open('labels.txt')]
m=timm.create_model('efficientnet_b0.ra_in1k',pretrained=False,num_classes=38); m.load_state_dict(torch.load('leaf_b0.pt')); m.eval()
x=torch.randn(1,3,128,128)
torch.onnx.export(m,x,'leaf_fp32.onnx',input_names=['image'],output_names=['logits'],opset_version=17,dynamic_axes={'image':{0:'n'},'logits':{0:'n'}},dynamo=False)
# fp16-free: try dynamic int8 on MatMul/Gemm only would barely shrink; keep fp32 unless quantized accuracy holds
quantize_dynamic('leaf_fp32.onnx','leaf_q.onnx',weight_type=QuantType.QUInt8,op_types_to_quantize=['Conv','MatMul','Gemm'])
R=json.load(open('results.json'))
Xt=np.load('Xtest.npy'); yt=np.load('Ytest.npy')
mean=np.array([0.485,0.456,0.406],np.float32).reshape(1,3,1,1); std=np.array([0.229,0.224,0.225],np.float32).reshape(1,3,1,1)
def acc(path,n=3000):
    s=ort.InferenceSession(path); p=[]
    for i in range(0,n,200):
        xb=(Xt[i:i+200].transpose(0,3,1,2).astype(np.float32)/255-mean)/std
        p.append(s.run(None,{'image':xb})[0].argmax(1))
    return float((np.concatenate(p)==yt[:n]).mean())
a32=acc('leaf_fp32.onnx'); aq=acc('leaf_q.onnx'); print('fp32',a32,'q',aq, os.path.getsize('leaf_fp32.onnx')/1e6, os.path.getsize('leaf_q.onnx')/1e6)
use='leaf_q.onnx' if aq>=a32-0.005 else 'leaf_fp32.onnx'
os.system(f'cp {use} {OUT}leaf.onnx'); print('using',use)
def pretty(n):
    crop,cond=n.split('___'); crop=crop.replace('_',' ').replace(',','').replace('(including sour)','').replace('(maize)','(maize)').strip()
    cond=cond.replace('_',' ').strip(); healthy=cond.lower()=='healthy'
    fix={'Cercospora leaf spot Gray leaf spot':'Cercospora / grey leaf spot','Common rust':'Common rust','Esca (Black Measles)':'Esca (black measles)','Leaf blight (Isariopsis Leaf Spot)':'Leaf blight (Isariopsis)','Haunglongbing (Citrus greening)':'Citrus greening (HLB)','Spider mites Two-spotted spider mite':'Spider mites','Tomato Yellow Leaf Curl Virus':'Yellow leaf curl virus','Tomato mosaic virus':'Mosaic virus'}
    cond=fix.get(cond,cond); cond=cond[0].upper()+cond[1:]
    return {'crop':crop,'cond':cond,'healthy':healthy}
# samples
t=pq.read_table('../pv/test-00000-of-00001.parquet'); labs=t.column('label').to_pylist(); imgs=t.column('image')
want=[('Tomato___Late_blight','Tomato late blight'),('Potato___Early_blight','Potato early blight'),('Corn_(maize)___Common_rust_','Maize rust'),('Tomato___healthy','Healthy tomato')]
samples=[]
for key,title in want:
    c=names.index(key); i=[k for k,l in enumerate(labs) if l==c][7]
    im=Image.open(io.BytesIO(imgs[i].as_py()['bytes'])).convert('RGB').resize((256,256))
    fn=key.split('___')[0][:6].lower().replace('(','')+'_'+key.split('___')[1][:10].lower().strip('_').replace(' ','_')+'.jpg'
    im.save(IMG+fn,quality=88); samples.append({'src':'img/leaf/'+fn,'title':title})
base=float(np.bincount(yt).max()/len(yt))
th=0.7
meta={'model':'EfficientNet-B0 (timm efficientnet_b0.ra_in1k) fine-tuned on PlantVillage','size':128,'mean':[0.485,0.456,0.406],'std':[0.229,0.224,0.225],
 'temperature':R['T'],'threshold':th,'labels':[pretty(n) for n in names],'raw_labels':names,'samples':samples,
 'metrics':{'top1':R['top1'],'testN':R['test_n'],'trainN':R['train_n'],'calN':R['cal_n'],'eceBefore':R['ece_before'],'eceAfter':R['ece_after'],
   'coverage':R[f'abstain_{th}']['coverage'],'accAnswered':R[f'abstain_{th}']['acc_answered'],'baseline':base,'onnxAccFirst3000':aq if use=='leaf_q.onnx' else a32}}
json.dump(meta,open(OUT+'leaf_meta.json','w'),indent=1); print(json.dumps(meta['metrics'],indent=1))
