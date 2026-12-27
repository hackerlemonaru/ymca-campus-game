import struct, json
p='repo/game-assets/characters/Casual_Female.glb'
d=open(p,'rb').read()
ln=struct.unpack('<I', d[12:16])[0]
j=json.loads(d[20:20+ln])
print('animations:', [a['name'] for a in j.get('animations',[])])
print('nodes:', [n.get('name','') for n in j.get('nodes',[])])
print('meshes:', len(j.get('meshes',[])), 'skins:', len(j.get('skins',[])))
for s in j.get('skins',[]):
    joints=[j['nodes'][i].get('name','') for i in s['joints']]
    print('joints:', joints[:40])
