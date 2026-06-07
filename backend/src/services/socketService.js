let io = null;

const init = (socketIoInstance) => {
  io = socketIoInstance;
  io.on('connection', (socket) => {
    console.log('Client connected to Socket.IO:', socket.id);
    
    // Listen for authentication / joining user-specific channel
    socket.on('join_user_room', (userId) => {
      socket.join(`user_${userId}`);
      console.log(`Socket ${socket.id} joined user_${userId}`);
    });
    
    socket.on('disconnect', () => {
      console.log('Client disconnected:', socket.id);
    });
  });
};

const getIo = () => io;

const emitToAll = (event, data) => {
  if (io) {
    io.emit(event, data);
  }
};

const emitToUser = (userId, event, data) => {
  if (io) {
    io.to(`user_${userId}`).emit(event, data);
  }
};

module.exports = {
  init,
  getIo,
  emitToAll,
  emitToUser,
};
