import { describe, expect, it } from 'vitest'
import { integratedConfigCvars } from './integrated-config'

const names = (text: string) => integratedConfigCvars([text]).map((c) => c.name)

describe('integratedConfigCvars', () => {
  it('keeps set, seta, setu and sets assignments', () => {
    expect(integratedConfigCvars(['set a 1\nseta b 2\nsetu c 3\nSETS d "x y"'])).toEqual([
      { name: 'a', value: '1' },
      { name: 'b', value: '2' },
      { name: 'c', value: '3' },
      { name: 'd', value: 'x y' },
    ])
  })

  it('keeps a bare catalog cvar and drops a bare unknown name', () => {
    expect(integratedConfigCvars(['fov 100\nnot_a_known_cvar 5'])).toEqual([
      { name: 'fov', value: '100' },
    ])
  })

  it('lets the last value win, lowercases names and orders by last assignment', () => {
    expect(integratedConfigCvars(['set Foo 1\nset bar 2', 'set FOO 3'])).toEqual([
      { name: 'bar', value: '2' },
      { name: 'foo', value: '3' },
    ])
  })

  it('handles comments and semicolon-separated commands', () => {
    expect(names('set a 1 // set b 2\nset c 3; bind x quit; set d 4')).toEqual(['a', 'c', 'd'])
    expect(integratedConfigCvars(['set motd "see http://x.y"'])).toEqual([
      { name: 'motd', value: 'see http://x.y' },
    ])
  })

  it('drops a value with an embedded semicolon and invalid names', () => {
    expect(names('set a "1;quit"\nset 1bad 2\nset bad-name 2')).toEqual([])
  })

  it('binds, aliases, exec and quit are never applied', () => {
    const text =
      'bind w +forward\nunbindall\nalias x "set a 1"\nexec autoexec.cfg\nquit\nconnect 1.2.3.4\ncmd say hi\nwait'
    expect(names(text)).toEqual([])
  })

  it('video mode, network, filesystem, sound, input, server and timing cvars are dropped', () => {
    const groups: Record<string, string[]> = {
      video: ['vid_fullscreen', 'r_mode', 'gl_mode', 'r_fullscreen', 'gl_driver', 'r_driver'],
      network: ['net_port', 'rate', 'port', 'qport', 'ip', 'adr0', 'password', 'cl_timeout'],
      filesystem: ['fs_basedir', 'basedir', 'homedir', 'game', 'gamedir', 'cddir'],
      sound: ['s_driver', 's_device', 's_volume'],
      input: ['in_grab', 'in_mouse'],
      server: ['sv_gravity', 'dedicated', 'maxclients', 'hostname', 'deathmatch', 'cheats'],
      timing: [
        'timescale',
        'fixedtime',
        'timedemo',
        'cl_paused',
        'paused',
        'developer',
        'logfile',
        'sys_x',
        'cl_demowait',
        'cl_autopause',
      ],
    }
    for (const list of Object.values(groups)) {
      expect(names(list.map((n) => `set ${n} 1`).join('\n'))).toEqual([])
    }
    expect(names('set fov 100\nset crosshair 2\nset VID_X 1')).toEqual(['fov', 'crosshair'])
  })

  it('a session cvar from a cfg is dropped', () => {
    expect(names('set scr_showpause 1\nset con_notifylines 4\nset scr_demobar 1')).toEqual([])
  })
})
