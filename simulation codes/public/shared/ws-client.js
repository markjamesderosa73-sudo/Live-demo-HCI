(function () {
  const GAUGE_ZONES = [
    { name: 'NORMAL', min: 0.5, max: 2.0, color: '#46d17d', rgb: [0.27, 0.82, 0.49] },
    { name: 'ALERT', min: 2.0, max: 3.0, color: '#ffb347', rgb: [1.0, 0.70, 0.28] },
    { name: 'WARNING', min: 3.0, max: 4.0, color: '#ff874a', rgb: [1.0, 0.48, 0.25] },
    { name: 'CRITICAL', min: 4.0, max: 5.0, color: '#ff6a5f', rgb: [1.0, 0.29, 0.26] }
  ];

  const SCENARIO_PRESETS = {
    normal: [4.0, 2.0, 0.0],
    monsoon: [38.0, 16.0, 6.0],
    storm: [68.0, 42.0, 22.0],
    flashflood: [95.0, 75.0, 45.0]
  };

  function getWebSocketUrl() {
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${protocol}://${window.location.host}`;
  }

  function createRiverClient(options = {}) {
    const role = options.role || 'pole';
    const onState = typeof options.onState === 'function' ? options.onState : function () {};
    const onPacket = typeof options.onPacket === 'function' ? options.onPacket : function () {};
    const onOpen = typeof options.onOpen === 'function' ? options.onOpen : function () {};
    const onClose = typeof options.onClose === 'function' ? options.onClose : function () {};
    const onError = typeof options.onError === 'function' ? options.onError : function () {};

    let socket = null;
    let retryDelay = 800;
    let stopped = false;

    function connect() {
      if (stopped) {
        return;
      }

      socket = new WebSocket(getWebSocketUrl());

      socket.addEventListener('open', () => {
        retryDelay = 800;
        socket.send(JSON.stringify({ role: role }));
        onOpen(socket);
      });

      socket.addEventListener('message', (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'state') {
            onState(message.state);
          } else if (message.type === 'packet') {
            onPacket(message);
          }
        } catch (error) {
          console.warn('River client message parse failed', error);
        }
      });

      socket.addEventListener('close', () => {
        onClose();
        if (!stopped) {
          setTimeout(connect, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 20000);
        }
      });

      socket.addEventListener('error', (event) => {
        onError(event);
      });
    }

    function send(payload) {
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        return false;
      }
      socket.send(JSON.stringify(payload));
      return true;
    }

    function disconnect() {
      stopped = true;
      if (socket) {
        socket.close();
      }
    }

    connect();

    return {
      send,
      disconnect,
      getSocket() {
        return socket;
      }
    };
  }

  window.RiverClient = {
    GAUGE_ZONES,
    SCENARIO_PRESETS,
    connect: createRiverClient,
    create: createRiverClient,
    getWebSocketUrl
  };
})();
